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
  await createAdminClient()
    .from("enrollment_process" as never)
    .update({ drive_folder_id: folder } as never)
    .eq("id", p.id);
  p.drive_folder_id = folder;
  return folder;
}
