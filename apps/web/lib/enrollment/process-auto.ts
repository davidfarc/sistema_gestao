import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { autoAdvance, factsOf, type TaskMap } from "./process";

/**
 * Depois de um envio de ficha: o card do aluno anda para frente se a etapa
 * atual ficou completa (nunca volta). Sem a migration 0078, não faz nada.
 */
export async function advanceAfterSubmit(
  childId: string,
  submitted: Record<string, string>,
  turma?: unknown,
): Promise<void> {
  try {
    const db = createAdminClient();
    const { data } = await db
      .from("enrollment_process" as never)
      .select("id, stage, tasks, turma")
      .eq("child_id", childId)
      .maybeSingle();
    const p = data as {
      id: string;
      stage: string;
      tasks: TaskMap;
      turma: string;
    } | null;
    if (!p) return;
    const stage = autoAdvance(
      p.stage,
      p.tasks ?? {},
      factsOf(submitted, turma, p.turma),
    );
    if (stage === p.stage) return;
    const now = new Date().toISOString();
    await db
      .from("enrollment_process" as never)
      .update({ stage, moved_at: now, updated_at: now } as never)
      .eq("id", p.id);
  } catch (e) {
    console.error("quadro de matrículas:", e instanceof Error ? e.message : e);
  }
}
