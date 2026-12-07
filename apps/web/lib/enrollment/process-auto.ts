import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { autoAdvance, factsOf, fichasReleased, type TaskMap } from "./process";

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

/** Quem marcou a negociação como "não se aplica" quando a escola não fez nenhuma. */
export const SYSTEM_NA = "sistema (sem negociação)";

type PatchRow = {
  id: string;
  stage: string;
  tasks: TaskMap;
  turma: string;
  appointment_id: string | null;
  devolutiva_appointment_id: string | null;
  updated_at: string;
  enrollment_child: {
    submitted: Record<string, string> | null;
    turma: string | null;
  } | null;
  enrollment_negotiation: { status: string }[] | null;
};

/**
 * Único jeito de mexer nas tarefas de um card. Relê o processo, aplica
 * `mutate` (que pode devolver uma mensagem de erro, ou colunas extras para
 * gravar) e grava só se ninguém mexeu no meio; se mexeu, tenta de novo.
 * Com `advance`, deixa o card andar sozinho (nunca volta).
 */
export async function patchTasks(
  processId: string,
  mutate: (
    tasks: TaskMap,
    p: PatchRow,
  ) => string | void | Record<string, unknown>,
  opts: { advance?: boolean } = {},
): Promise<{ ok: true; stage: string } | { ok: false; error: string }> {
  const db = createAdminClient();
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data } = await db
      .from("enrollment_process" as never)
      .select(
        "id, stage, tasks, turma, appointment_id, devolutiva_appointment_id, updated_at, enrollment_child(submitted, turma:data->cadastro_matricula->>turma), enrollment_negotiation(status)",
      )
      .eq("id", processId)
      .maybeSingle();
    const p = data as unknown as PatchRow | null;
    if (!p) return { ok: false, error: "Card não encontrado." };
    const tasks: TaskMap = { ...(p.tasks ?? {}) };
    const extra = mutate(tasks, p);
    if (typeof extra === "string") return { ok: false, error: extra };
    // Sem negociação (nenhuma feita pela escola) e documentos resolvidos: a
    // coluna Negociação não segura o card.
    if (
      opts.advance &&
      !tasks.negociacao?.s &&
      !(p.enrollment_negotiation ?? []).some((n) => n.status !== "cancelada") &&
      fichasReleased(
        tasks,
        factsOf(
          p.enrollment_child?.submitted,
          p.enrollment_child?.turma,
          p.turma,
        ),
      )
    )
      tasks.negociacao = {
        ...(tasks.negociacao?.files ? { files: tasks.negociacao.files } : {}),
        s: "na",
        at: new Date().toISOString(),
        by: SYSTEM_NA,
      };
    const stage = opts.advance
      ? autoAdvance(
          p.stage,
          tasks,
          factsOf(
            p.enrollment_child?.submitted,
            p.enrollment_child?.turma,
            p.turma,
          ),
        )
      : p.stage;
    const now = new Date().toISOString();
    const { data: done, error } = await db
      .from("enrollment_process" as never)
      .update({
        ...(extra ?? {}),
        tasks,
        stage,
        updated_at: now,
        ...(stage !== p.stage ? { moved_at: now } : {}),
      } as never)
      .eq("id", p.id)
      .eq("stage", p.stage)
      .eq("updated_at", p.updated_at)
      .select("id");
    if (error) {
      console.error("matrícula: tarefas", error.message);
      return { ok: false, error: "Não foi possível salvar." };
    }
    if (done?.length) return { ok: true, stage };
  }
  return { ok: false, error: "O card mudou ao mesmo tempo. Tente de novo." };
}
