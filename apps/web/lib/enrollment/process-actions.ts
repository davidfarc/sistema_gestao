"use server";

import { ageVsTurma } from "@/lib/enrollment/age";
import { createAdminClient } from "@/lib/supabase/admin";

import { actorName, requireEnrollmentActor } from "./access";
import {
  ALL_TASKS,
  factsOf,
  fichasReleased,
  fmtDateBR,
  transferDeadline,
  STAGE_IDS,
  taskState,
  type TaskMap,
  type TaskState,
} from "./process";
import { familyPhone } from "./contact";
import { syncFicha1Prime } from "./prime-sync";
import { patchTasks } from "./process-auto";
import type { Answers } from "./schema";

/**
 * Quadro de Matrículas (migration 0078). Um card por aluno; quem acessa as
 * matrículas (Novos alunos ou Gestão de Vila) vê e mexe.
 */

export interface ProcessDetail {
  id: string;
  familyLabel: string;
  familyId: string;
  token: string;
  student: string;
  turma: string;
  contact: string;
  phone: string;
  stage: string;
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
  /** A família disse que a transferência definitiva ainda não foi emitida. */
  transfer: { deadline: string; at: string } | null;
  /** Aviso de idade × turma (só aviso, nunca trava). */
  ageAlert: string | null;
}

interface Row {
  id: string;
  stage: string;
  tasks: TaskMap;
  drive_folder_id: string;
  turma?: string;
  enrollment_family: {
    id: string;
    label: string;
    token: string;
    data: Answers;
  } | null;
  enrollment_child: {
    data: Record<string, Answers>;
    submitted: Record<string, string>;
  } | null;
}

const SELECT =
  "id, stage, tasks, drive_folder_id, turma, enrollment_family(id, label, token, data), enrollment_child(data, submitted)";
const str = (v: unknown) => (typeof v === "string" ? v : "");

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
  const fam = r.enrollment_family?.data ?? {};
  const kid = r.enrollment_child?.data ?? {};
  const f1 = kid.cadastro_matricula ?? {};
  return {
    id: r.id,
    familyLabel: r.enrollment_family?.label ?? "",
    familyId: r.enrollment_family?.id ?? "",
    token: r.enrollment_family?.token ?? "",
    student:
      str(f1.aluno_nome) ||
      str(kid.ficha_estudante?.aluno_nome) ||
      "(aluno ainda sem nome)",
    turma: str(f1.turma) || r.turma || "",
    contact: str(fam.contato_nome) || str(fam.mae_nome) || str(fam.pai_nome),
    phone: familyPhone(fam),
    stage: STAGE_IDS.includes(r.stage) ? r.stage : STAGE_IDS[0]!,
    tasks,
    folderUrl: r.drive_folder_id
      ? `https://drive.google.com/drive/folders/${r.drive_folder_id}`
      : "",
    released: {
      on: Boolean(r.tasks?.fichas_liberadas),
      by: r.tasks?.fichas_liberadas?.by,
      at: r.tasks?.fichas_liberadas?.at,
      auto:
        fichasReleased(r.tasks ?? {}, submitted) && !r.tasks?.fichas_liberadas,
    },
    ageAlert: ageVsTurma(
      f1.aluno_nascimento,
      str(f1.turma) || r.turma,
      f1.ano_letivo,
    ),
    transfer:
      r.tasks?.transferencia_prazo?.s === "feito"
        ? {
            deadline: fmtDateBR(
              transferDeadline(
                str(f1.ano_letivo),
                r.tasks.transferencia_prazo.at,
              ),
            ),
            at: r.tasks.transferencia_prazo.at ?? "",
          }
        : null,
  };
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
  if (!(await load(id, actor.organizationId as string)))
    return { ok: false, error: "Card não encontrado." };
  const by = await actorName(actor.userId as string);
  const r = await patchTasks(
    id,
    (tasks) => {
      const files = tasks[key]?.files;
      if (state === "pendente") {
        // Volta a pendente sem perder os arquivos já anexados.
        if (files?.length) tasks[key] = { files };
        else delete tasks[key];
      } else tasks[key] = { files, s: state, at: new Date().toISOString(), by };
    },
    { advance: state !== "pendente" },
  );
  if (r.ok && key === "negociacao" && state !== "pendente") {
    // A ficha em aberto acompanha a decisão da equipe; senão a família fica
    // esperando um aceite que não vai acontecer.
    const now = new Date().toISOString();
    await createAdminClient()
      .from("enrollment_negotiation" as never)
      .update(
        (state === "na"
          ? { status: "cancelada", updated_at: now }
          : {
              status: "aceita",
              accepted_manual: true,
              accepted_at: now,
              updated_at: now,
            }) as never,
      )
      .eq("process_id", id)
      .in("status", ["rascunho", "enviada"]);
    await syncFicha1Prime(id);
  }
  return r;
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

/** Libera as fichas para a família sem esperar todos os documentos (para não travar). */
export async function releaseFichas(
  id: string,
  on: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireEnrollmentActor();
  if (!(await load(id, actor.organizationId as string)))
    return { ok: false, error: "Card não encontrado." };
  const by = await actorName(actor.userId as string);
  return patchTasks(
    id,
    (tasks) => {
      if (on)
        tasks.fichas_liberadas = {
          s: "feito",
          at: new Date().toISOString(),
          by,
        };
      else delete tasks.fichas_liberadas;
    },
    { advance: on },
  );
}

/** A matrícula ligada a este card do pipeline "Matrículas" (migration 0080), se houver e se a pessoa tiver acesso. */
export async function processForCard(cardId: string): Promise<string | null> {
  const actor = await requireEnrollmentActor().catch(() => null);
  if (!actor) return null;
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select("id")
    .eq("card_id", cardId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

/** O pipeline "Matrículas" da organização (criado pela migration 0080). */
export async function enrollmentBoardId(): Promise<string | null> {
  const actor = await requireEnrollmentActor();
  const { data } = await createAdminClient()
    .from("board")
    .select("id")
    .eq("organization_id", actor.organizationId as string)
    .eq("system_kind" as never, "matriculas" as never)
    .maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}
