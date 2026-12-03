import { NextResponse } from "next/server";

import { provisionAndGetActor } from "@/lib/actor";
import {
  createFolder,
  driveConfigured,
  ENROLLMENT_ROOT,
  uploadFile,
} from "@/lib/drive/google";
import { canManageEnrollment } from "@/lib/enrollment/access";
import { ALL_TASKS, autoAdvance, type TaskMap } from "@/lib/enrollment/process";
import type { Answers } from "@/lib/enrollment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};
const MAX = 15 * 1024 * 1024;

/**
 * Documento de matrícula: a equipe anexa no card e o arquivo vai para a pasta
 * do aluno no Google Drive (criada no primeiro envio). A tarefa fica feita.
 */
export async function POST(request: Request) {
  const actor = await provisionAndGetActor();
  if (!actor || !canManageEnrollment(actor))
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  if (!driveConfigured())
    return NextResponse.json(
      { error: "O Google Drive ainda não está ligado no servidor." },
      { status: 503 },
    );

  const form = await request.formData().catch(() => null);
  const id = String(form?.get("process") ?? "");
  const key = String(form?.get("task") ?? "");
  const file = form?.get("file");
  const def = ALL_TASKS.find((t) => t.key === key && t.doc);
  if (!/^[0-9a-f-]{36}$/.test(id) || !def || !(file instanceof File))
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext)
    return NextResponse.json(
      { error: "Envie PDF ou foto (JPG, PNG, WEBP, HEIC)." },
      { status: 400 },
    );
  if (file.size > MAX)
    return NextResponse.json(
      { error: "Arquivo muito grande (máximo 15 MB)." },
      { status: 400 },
    );

  const db = createAdminClient();
  const { data } = await db
    .from("enrollment_process" as never)
    .select(
      "id, stage, tasks, drive_folder_id, enrollment_child(data, submitted), enrollment_family(label)",
    )
    .eq("id", id)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  const p = data as {
    id: string;
    stage: string;
    tasks: TaskMap;
    drive_folder_id: string;
    enrollment_child: {
      data: Record<string, Answers>;
      submitted: Record<string, string>;
    } | null;
    enrollment_family: { label: string } | null;
  } | null;
  if (!p)
    return NextResponse.json(
      { error: "Card não encontrado." },
      { status: 404 },
    );

  const f1 = p.enrollment_child?.data?.cadastro_matricula ?? {};
  const student =
    (typeof f1.aluno_nome === "string" && f1.aluno_nome.trim()) ||
    p.enrollment_family?.label ||
    "Aluno";
  const clean = (s: string) =>
    s
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  try {
    let folder = p.drive_folder_id;
    if (!folder) {
      const turma = typeof f1.turma === "string" ? f1.turma : "";
      folder = await createFolder(
        clean(`${student}${turma ? ` - ${turma}` : ""} (${p.id.slice(0, 6)})`),
        ENROLLMENT_ROOT,
      );
      await db
        .from("enrollment_process" as never)
        .update({ drive_folder_id: folder } as never)
        .eq("id", p.id);
    }
    const day = new Date()
      .toLocaleDateString("pt-BR", { timeZone: "America/Recife" })
      .replace(/\//g, "-");
    const name = clean(`${def.label} - ${student} - ${day}`) + `.${ext}`;
    const fileId = await uploadFile(
      {
        name,
        mimetype: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
      folder,
    );

    const { data: u } = await db
      .from("app_user")
      .select("name, email")
      .eq("id", actor.userId as string)
      .maybeSingle();
    const who =
      (u as { name: string | null; email: string | null } | null) ?? null;
    const tasks: TaskMap = { ...(p.tasks ?? {}) };
    const prev = tasks[key]?.files ?? [];
    tasks[key] = {
      s: "feito",
      at: new Date().toISOString(),
      by: who?.name || who?.email || "equipe",
      files: [...prev, { id: fileId, name }],
    };
    const stage = autoAdvance(
      p.stage,
      tasks,
      p.enrollment_child?.submitted ?? {},
    );
    const now = new Date().toISOString();
    await db
      .from("enrollment_process" as never)
      .update({
        tasks,
        stage,
        updated_at: now,
        ...(stage !== p.stage ? { moved_at: now } : {}),
      } as never)
      .eq("id", p.id);
    return NextResponse.json({ ok: true, stage, folder });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error ? e.message : "Não foi possível enviar ao Drive.",
      },
      { status: 502 },
    );
  }
}
