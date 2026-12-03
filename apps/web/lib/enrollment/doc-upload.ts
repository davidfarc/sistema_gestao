import "server-only";

import { driveConfigured, uploadFile } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

import { driveName, ensureStudentFolder } from "./drive-folder";
import { ALL_TASKS, autoAdvance, factsOf, type TaskMap } from "./process";
import type { Answers } from "./schema";

const TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heic",
};
const MAX = 15 * 1024 * 1024;

type Result =
  | { ok: true; stage: string; folder: string }
  | { ok: false; error: string; status: number };

/**
 * Grava um documento de matrícula na pasta do aluno no Google Drive (criada
 * no primeiro envio) e marca a tarefa como feita. Usado pela equipe (card) e
 * pela família (link). `by` vai no registro da tarefa.
 */
export async function storeEnrollmentDoc(input: {
  where: { processId: string; organizationId: string } | { childId: string };
  key: string;
  file: unknown;
  by: string;
  /** A ficha de negociação assinada à mão só entra pela equipe. */
  allowNegotiation: boolean;
}): Promise<Result> {
  if (!driveConfigured())
    return {
      ok: false,
      error: "O envio de documentos ainda não está ligado no servidor.",
      status: 503,
    };
  const def = ALL_TASKS.find((t) => t.key === input.key && t.doc);
  const file = input.file;
  if (
    !def ||
    (def.key === "negociacao" && !input.allowNegotiation) ||
    !(file instanceof File)
  )
    return { ok: false, error: "Pedido inválido.", status: 400 };
  const ext = TYPES[file.type];
  if (!ext)
    return {
      ok: false,
      error: "Envie PDF ou foto (JPG, PNG, WEBP, HEIC).",
      status: 400,
    };
  if (file.size > MAX)
    return {
      ok: false,
      error: "Arquivo muito grande (máximo 15 MB).",
      status: 400,
    };

  const db = createAdminClient();
  let q = db
    .from("enrollment_process" as never)
    .select(
      "id, stage, tasks, drive_folder_id, turma, enrollment_child(data, submitted), enrollment_family(label)",
    );
  q =
    "childId" in input.where
      ? q.eq("child_id", input.where.childId)
      : q
          .eq("id", input.where.processId)
          .eq("organization_id", input.where.organizationId);
  const { data } = await q.maybeSingle();
  const p = data as unknown as {
    id: string;
    stage: string;
    tasks: TaskMap;
    drive_folder_id: string;
    turma: string;
    enrollment_child: {
      data: Record<string, Answers>;
      submitted: Record<string, string>;
    } | null;
    enrollment_family: { label: string } | null;
  } | null;
  if (!p) return { ok: false, error: "Card não encontrado.", status: 404 };

  const f1 = p.enrollment_child?.data?.cadastro_matricula ?? {};
  const student =
    (typeof f1.aluno_nome === "string" && f1.aluno_nome.trim()) ||
    p.enrollment_family?.label ||
    "Aluno";
  const turma = typeof f1.turma === "string" ? f1.turma : p.turma;
  try {
    const folder = await ensureStudentFolder(p, student, turma);
    const day = new Date()
      .toLocaleDateString("pt-BR", { timeZone: "America/Recife" })
      .replace(/\//g, "-");
    const name = `${driveName(`${def.label} - ${student} - ${day}`)}.${ext}`;
    const fileId = await uploadFile(
      {
        name,
        mimetype: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
      folder,
    );

    // Relê as tarefas (dois envios ao mesmo tempo não se apagam).
    const { data: fresh } = await db
      .from("enrollment_process" as never)
      .select("stage, tasks")
      .eq("id", p.id)
      .single();
    const cur = (fresh as { stage: string; tasks: TaskMap } | null) ?? p;
    const tasks: TaskMap = { ...(cur.tasks ?? {}) };
    const now = new Date().toISOString();
    tasks[input.key] = {
      s: "feito",
      at: now,
      by: input.by,
      files: [...(tasks[input.key]?.files ?? []), { id: fileId, name }],
    };
    const stage = autoAdvance(
      cur.stage,
      tasks,
      factsOf(p.enrollment_child?.submitted, turma),
    );
    await db
      .from("enrollment_process" as never)
      .update({
        tasks,
        stage,
        updated_at: now,
        ...(stage !== cur.stage ? { moved_at: now } : {}),
      } as never)
      .eq("id", p.id);
    if (input.key === "negociacao") {
      // Ficha de negociação assinada à mão: a negociação em aberto vale como aceita.
      await db
        .from("enrollment_negotiation" as never)
        .update({
          status: "aceita",
          accepted_manual: true,
          accepted_at: now,
          pdf_file_id: fileId,
          updated_at: now,
        } as never)
        .eq("process_id", p.id)
        .in("status", ["rascunho", "enviada"]);
    }
    return { ok: true, stage, folder };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error ? e.message : "Não foi possível enviar ao Drive.",
      status: 502,
    };
  }
}
