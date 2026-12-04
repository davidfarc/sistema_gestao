import "server-only";

import { createFolder, ENROLLMENT_ROOT } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

const clean = (s: string) =>
  s
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const driveName = clean;

/** Pasta do aluno no Drive (cria no primeiro uso e guarda o id no card). */
export async function ensureStudentFolder(
  p: { id: string; drive_folder_id: string },
  student: string,
  turma: string,
): Promise<string> {
  if (p.drive_folder_id) return p.drive_folder_id;
  const folder = await createFolder(
    clean(
      `${student || "Aluno"}${turma ? ` - ${turma}` : ""} (${p.id.slice(0, 6)})`,
    ),
    ENROLLMENT_ROOT,
  );
  // Só grava se ninguém criou a pasta no meio (dois envios ao mesmo tempo);
  // se criou, usa a que ficou gravada (a outra fica vazia no Drive).
  const db = createAdminClient();
  const { data: won } = await db
    .from("enrollment_process" as never)
    .update({ drive_folder_id: folder } as never)
    .eq("id", p.id)
    .eq("drive_folder_id", "")
    .select("id");
  if (!won?.length) {
    const { data } = await db
      .from("enrollment_process" as never)
      .select("drive_folder_id")
      .eq("id", p.id)
      .single();
    const stored = (data as { drive_folder_id: string } | null)
      ?.drive_folder_id;
    if (stored) {
      p.drive_folder_id = stored;
      return stored;
    }
  }
  p.drive_folder_id = folder;
  return folder;
}
