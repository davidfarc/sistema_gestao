"use server";

import { createAdminClient } from "@/lib/supabase/admin";

import { requireEnrollmentActor } from "./access";
import {
  ALL_TASKS,
  factsOf,
  fichasReleased,
  autoAdvance,
  pendingBehind,
  STAGE_IDS,
  STAGES,
  taskState,
  type TaskMap,
  type TaskState,
} from "./process";
import type { Answers } from "./schema";

/**
 * Quadro de Matrículas (migration 0078). Um card por aluno; quem acessa as
 * matrículas (Novos alunos ou Gestão de Vila) vê e mexe.
 */

export interface ProcessCard {
  id: string;
  familyId: string;
  familyLabel: string;
  token: string;
  student: string;
  turma: string;
  contact: string;
  phone: string;
  stage: string;
  submitted: Record<string, string>;
  pending: string[];
  docs: { done: number; total: number };
  movedAt: string;
}

export interface ProcessDetail extends ProcessCard {
  tasks: Record<
    string,
    {
      state: TaskState;
      at?: string;
      by?: string;
      files?: { url: string; name: string }[];
    }
  >;
  folderUrl: string;
  released: { on: boolean; by?: string; at?: string; auto: boolean };
}

interface Row {
  id: string;
  family_id: string;
  child_id: string;
  stage: string;
  tasks: TaskMap;
  drive_folder_id: string;
  turma?: string;
  moved_at: string;
  enrollment_family: { label: string; token: string; data: Answers } | null;
  enrollment_child: {
    data: Record<string, Answers>;
    submitted: Record<string, string>;
  } | null;
}

const SELECT =
  "id, family_id, child_id, stage, tasks, drive_folder_id, turma, moved_at, enrollment_family(label, token, data), enrollment_child(data, submitted)";
const MISSING =
  "O Quadro de Matrículas ainda não está ativo (falta aplicar a migration 0078).";
const str = (v: unknown) => (typeof v === "string" ? v : "");

function toCard(r: Row): ProcessCard {
  const fam = r.enrollment_family?.data ?? {};
  const kid = r.enrollment_child?.data ?? {};
  const f1 = kid.cadastro_matricula ?? {};
  const f2 = kid.ficha_estudante ?? {};
  const submitted = factsOf(r.enrollment_child?.submitted, f1.turma, r.turma);
  const tasks = r.tasks ?? {};
  const docs = STAGES.find((s) => s.id === "documentos")!.tasks;
  return {
    id: r.id,
    familyId: r.family_id,
    familyLabel: r.enrollment_family?.label ?? "",
    token: r.enrollment_family?.token ?? "",
    student:
      str(f1.aluno_nome) || str(f2.aluno_nome) || "(aluno ainda sem nome)",
    turma: str(f1.turma),
    contact: str(fam.contato_nome) || str(fam.mae_nome) || str(fam.pai_nome),
    phone: str(fam.fam_celular),
    stage: STAGE_IDS.includes(r.stage) ? r.stage : "fichas",
    submitted,
    pending: pendingBehind(r.stage, tasks, submitted).map((t) => t.label),
    docs: {
      done: docs.filter(
        (t) => taskState(t.key, tasks, submitted) !== "pendente",
      ).length,
      total: docs.length,
    },
    movedAt: r.moved_at,
  };
}

export async function listProcesses(): Promise<
  { ok: true; cards: ProcessCard[] } | { ok: false; error: string }
> {
  const actor = await requireEnrollmentActor();
  const { data, error } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(SELECT)
    .eq("organization_id", actor.organizationId as string)
    .is("archived_at", null)
    .order("moved_at", { ascending: false })
    .limit(500);
  if (error)
    return {
      ok: false,
      error: error.message.includes("enrollment_process")
        ? MISSING
        : error.message,
    };
  return { ok: true, cards: ((data ?? []) as unknown as Row[]).map(toCard) };
}

async function load(id: string, org: string): Promise<Row | null> {
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(SELECT)
    .eq("id", id)
    .eq("organization_id", org)
    .maybeSingle();
  return (data as unknown as Row | null) ?? null;
}

export async function processDetail(id: string): Promise<ProcessDetail | null> {
  const actor = await requireEnrollmentActor();
  const r = await load(id, actor.organizationId as string);
  if (!r) return null;
  const submitted = factsOf(
    r.enrollment_child?.submitted,
    r.enrollment_child?.data?.cadastro_matricula?.turma,
    r.turma,
  );
  const tasks: ProcessDetail["tasks"] = {};
  for (const t of ALL_TASKS) {
    const v = r.tasks?.[t.key];
    tasks[t.key] = {
      state: taskState(t.key, r.tasks ?? {}, submitted),
      at:
        v?.at ??
        (t.key === "ficha1"
          ? submitted.cadastro_matricula
          : t.key === "ficha2"
            ? submitted.ficha_estudante
            : undefined),
      by: v?.by,
      files: v?.files?.map((f) => ({
        name: f.name,
        url: `https://drive.google.com/file/d/${f.id}/view`,
      })),
    };
  }
  return {
    ...toCard(r),
    tasks,
    folderUrl: r.drive_folder_id
      ? `https://drive.google.com/drive/folders/${r.drive_folder_id}`
      : "",
    released: {
      on: Boolean(r.tasks?.fichas_liberadas),
      by: r.tasks?.fichas_liberadas?.by,
      at: r.tasks?.fichas_liberadas?.at,
      auto: fichasReleased(r.tasks ?? {}) && !r.tasks?.fichas_liberadas,
    },
  };
}

async function editorName(userId: string): Promise<string> {
  const { data } = await createAdminClient()
    .from("app_user")
    .select("name, email")
    .eq("id", userId)
    .maybeSingle();
  const u = data as { name: string | null; email: string | null } | null;
  return u?.name || u?.email || "equipe";
}

type R = { ok: true; stage: string } | { ok: false; error: string };

/** Marca uma tarefa (feito, não se aplica ou de volta a pendente) e deixa a automação avançar. */
export async function setTask(
  id: string,
  key: string,
  state: TaskState,
): Promise<R> {
  const actor = await requireEnrollmentActor();
  const def = ALL_TASKS.find((t) => t.key === key);
  if (!def || def.auto) return { ok: false, error: "Tarefa inválida." };
  if (state === "na" && !def.optional)
    return {
      ok: false,
      error: 'Esta tarefa não pode ficar como "não se aplica".',
    };
  const r = await load(id, actor.organizationId as string);
  if (!r) return { ok: false, error: "Card não encontrado." };
  const tasks: TaskMap = { ...(r.tasks ?? {}) };
  if (state === "pendente") delete tasks[key];
  else
    tasks[key] = {
      ...tasks[key],
      s: state,
      at: new Date().toISOString(),
      by: await editorName(actor.userId as string),
    };
  const stage =
    state === "pendente"
      ? r.stage
      : autoAdvance(
          r.stage,
          tasks,
          factsOf(
            r.enrollment_child?.submitted,
            r.enrollment_child?.data?.cadastro_matricula?.turma,
            r.turma,
          ),
        );
  const now = new Date().toISOString();
  const { error } = await createAdminClient()
    .from("enrollment_process" as never)
    .update({
      tasks,
      stage,
      updated_at: now,
      ...(stage !== r.stage ? { moved_at: now } : {}),
    } as never)
    .eq("id", r.id);
  return error ? { ok: false, error: error.message } : { ok: true, stage };
}

/** Mover à mão: para qualquer etapa (as pendências ficam marcadas no card). */
export async function moveProcess(id: string, stage: string): Promise<R> {
  const actor = await requireEnrollmentActor();
  if (!STAGE_IDS.includes(stage))
    return { ok: false, error: "Etapa inválida." };
  const now = new Date().toISOString();
  const { error } = await createAdminClient()
    .from("enrollment_process" as never)
    .update({ stage, moved_at: now, updated_at: now } as never)
    .eq("id", id)
    .eq("organization_id", actor.organizationId as string);
  return error ? { ok: false, error: error.message } : { ok: true, stage };
}

export async function archiveProcess(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireEnrollmentActor();
  const { error } = await createAdminClient()
    .from("enrollment_process" as never)
    .update({ archived_at: new Date().toISOString() } as never)
    .eq("id", id)
    .eq("organization_id", actor.organizationId as string);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Libera as fichas para a família sem esperar todos os documentos (para não travar). */
export async function releaseFichas(
  id: string,
  on: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireEnrollmentActor();
  const r = await load(id, actor.organizationId as string);
  if (!r) return { ok: false, error: "Card não encontrado." };
  const tasks: TaskMap = { ...(r.tasks ?? {}) };
  if (on)
    tasks.fichas_liberadas = {
      s: "feito",
      at: new Date().toISOString(),
      by: await editorName(actor.userId as string),
    };
  else delete tasks.fichas_liberadas;
  const { error } = await createAdminClient()
    .from("enrollment_process" as never)
    .update({ tasks, updated_at: new Date().toISOString() } as never)
    .eq("id", r.id);
  return error ? { ok: false, error: error.message } : { ok: true };
}
