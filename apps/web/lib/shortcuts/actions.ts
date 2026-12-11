"use server";

import { revalidatePath } from "next/cache";

import { requireActor } from "@/lib/actor";
import { byName } from "@/lib/board/queries";
import { normalizeHref, SHORTCUT_PDF_MAX, type ShortcutView } from "@/lib/shortcuts/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "shortcut-files";

export async function loadShortcuts(): Promise<ShortcutView[]> {
  const db = await createClient(); // sessão → RLS
  type Row = {
    id: string;
    label: string;
    description: string | null;
    href: string;
    icon: string | null;
    position: number;
    file_path?: string | null;
  };
  const full = await db
    .from("shortcut")
    .select("id, label, description, href, icon, position, file_path")
    .order("position");
  // Sem a migration 0093 (coluna file_path), os atalhos continuam aparecendo.
  const data: Row[] | null = full.error
    ? (
        await db
          .from("shortcut")
          .select("id, label, description, href, icon, position")
          .order("position")
      ).data
    : full.data;
  return (data ?? []).map((s) => ({
    id: s.id,
    label: s.label,
    description: s.description,
    href: s.href,
    icon: s.icon,
    position: Number(s.position),
    isFile: Boolean(s.file_path),
  }));
}

type Input = {
  label: string;
  description?: string;
  /** Destino do link (ignorado quando há PDF). */
  href: string;
  icon?: string;
  /** Editando um atalho de PDF sem trocar o arquivo. */
  keepPdf?: boolean;
};
type Result = { ok: true } | { ok: false; error: string };

/** PDF novo (campo "pdf" do FormData), se veio um. */
function pdfOf(files?: FormData): File | null {
  const f = files?.get("pdf");
  return f instanceof File && f.size > 0 ? f : null;
}

function checkPdf(pdf: File): string | null {
  if (pdf.type !== "application/pdf" && !/\.pdf$/i.test(pdf.name)) return "Envie um arquivo PDF.";
  if (pdf.size > SHORTCUT_PDF_MAX) return "O PDF passa de 10 MB.";
  return null;
}

async function uploadPdf(path: string, pdf: File): Promise<string | null> {
  const { error } = await createAdminClient()
    .storage.from(BUCKET)
    .upload(path, await pdf.arrayBuffer(), { contentType: "application/pdf", upsert: true });
  return error
    ? error.message.toLowerCase().includes("bucket")
      ? "Falta aplicar a migration 0093."
      : "Não foi possível enviar o PDF."
    : null;
}

export async function createShortcut(input: Input, files?: FormData): Promise<Result> {
  const actor = await requireActor("board:configure");
  const org = actor.organizationId as string;
  const label = input.label.trim();
  if (!label) return { ok: false, error: "Dê um nome ao atalho." };
  const pdf = pdfOf(files);
  const href = pdf ? "" : normalizeHref(input.href);
  if (!pdf && !href) return { ok: false, error: "Informe o destino (link, pipeline ou PDF)." };
  if (pdf) {
    const bad = checkPdf(pdf);
    if (bad) return { ok: false, error: bad };
  }

  const db = createAdminClient();
  const { data: last } = await db
    .from("shortcut")
    .select("position")
    .eq("organization_id", org)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const id = crypto.randomUUID();
  let filePath: string | null = null;
  if (pdf) {
    filePath = `${org}/${id}.pdf`;
    const err = await uploadPdf(filePath, pdf);
    if (err) return { ok: false, error: err };
  }
  const { error } = await db.from("shortcut").insert({
    id,
    organization_id: org,
    label,
    description: input.description?.trim() || null,
    href: filePath ? `/atalhos/${id}` : href,
    icon: input.icon || null,
    position: last ? Number(last.position) + 1 : 0,
    ...(filePath ? { file_path: filePath } : {}),
  });
  if (error) {
    if (filePath) await db.storage.from(BUCKET).remove([filePath]);
    return {
      ok: false,
      error: error.message.includes("file_path") ? "Falta aplicar a migration 0093." : error.message,
    };
  }
  revalidatePath("/");
  return { ok: true };
}

export async function updateShortcut(id: string, input: Input, files?: FormData): Promise<Result> {
  const actor = await requireActor("board:configure");
  const org = actor.organizationId as string;
  const label = input.label.trim();
  if (!label) return { ok: false, error: "Dê um nome ao atalho." };

  const db = createAdminClient();
  const { data: row } = await db
    .from("shortcut")
    .select("file_path")
    .eq("id", id)
    .eq("organization_id", org)
    .maybeSingle();
  if (!row) return { ok: false, error: "Atalho não encontrado." };
  const current = (row as { file_path?: string | null }).file_path ?? null;

  const pdf = pdfOf(files);
  let filePath: string | null = null;
  let href: string;
  if (pdf) {
    const bad = checkPdf(pdf);
    if (bad) return { ok: false, error: bad };
    filePath = current ?? `${org}/${id}.pdf`;
    const err = await uploadPdf(filePath, pdf);
    if (err) return { ok: false, error: err };
    href = `/atalhos/${id}`;
  } else if (input.keepPdf && current) {
    filePath = current;
    href = `/atalhos/${id}`;
  } else {
    href = normalizeHref(input.href);
    if (!href) return { ok: false, error: "Informe o destino (link, pipeline ou PDF)." };
  }

  const { error } = await db
    .from("shortcut")
    .update({
      label,
      description: input.description?.trim() || null,
      href,
      icon: input.icon || null,
      ...(filePath || current ? { file_path: filePath } : {}),
    })
    .eq("id", id)
    .eq("organization_id", org);
  if (error) return { ok: false, error: error.message };
  // Deixou de ser PDF: o arquivo sai do bucket.
  if (current && !filePath) await db.storage.from(BUCKET).remove([current]);
  revalidatePath("/");
  return { ok: true };
}

export async function deleteShortcut(id: string): Promise<void> {
  const actor = await requireActor("board:configure");
  const db = createAdminClient();
  const { data: row } = await db
    .from("shortcut")
    .select("file_path")
    .eq("id", id)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  if (!row) return;
  await db.from("shortcut").delete().eq("id", id);
  const path = (row as { file_path?: string | null }).file_path;
  if (path) await db.storage.from(BUCKET).remove([path]);
  revalidatePath("/");
}

/** Move um atalho uma casa; regrava a sequência (normaliza posições). */
export async function moveShortcut(id: string, dir: "up" | "down"): Promise<void> {
  const actor = await requireActor("board:configure");
  const db = createAdminClient();
  const { data } = await db
    .from("shortcut")
    .select("id")
    .eq("organization_id", actor.organizationId as string)
    .order("position");
  const list = data ?? [];

  const i = list.findIndex((s) => s.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];

  await Promise.all(
    list.map((s, idx) => db.from("shortcut").update({ position: idx }).eq("id", s.id)),
  );
  revalidatePath("/");
}

/** Pipelines visíveis, para oferecer como destino do atalho. */
export async function loadBoardOptions(): Promise<{ id: string; name: string }[]> {
  const db = await createClient();
  const { data } = await db.from("board").select("id, name").is("archived_at", null);
  return (data ?? []).map((b) => ({ id: b.id, name: b.name })).sort(byName);
}
