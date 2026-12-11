import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * PDF de um atalho da tela Início. Só para quem está logado (o middleware
 * manda para o login) e da mesma organização: a leitura do atalho passa pela
 * RLS da sessão. O arquivo vem do bucket privado e abre no navegador.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Atalho não encontrado.", { status: 404 });

  const db = await createClient();
  const { data } = await db.from("shortcut").select("label, file_path").eq("id", id).maybeSingle();
  const row = data as { label: string; file_path: string | null } | null;
  if (!row?.file_path) return new Response("Atalho não encontrado.", { status: 404 });

  const { data: file, error } = await createAdminClient()
    .storage.from("shortcut-files")
    .download(row.file_path);
  if (error || !file) return new Response("Não foi possível abrir o PDF.", { status: 502 });

  const name = (row.label.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim() || "atalho") + ".pdf";
  return new Response(file, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
