import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { appointmentInfo, familyMayBook } from "./anamnese";
import { DOCS, fichasReleased, type TaskMap } from "./process";

/**
 * Caminho da família no link (para cada filho): 1) aceite da negociação (se a
 * escola fez uma), 2) envio dos documentos, 3) fichas. As fichas só abrem com
 * os documentos resolvidos ou quando a equipe libera.
 */

export interface JourneyDoc {
  key: string;
  label: string;
  hint?: string;
  familyNA: boolean;
  state: "pendente" | "feito" | "na";
  files: string[];
}
export interface JourneyAnamnese {
  state: "locked" | "open" | "booked" | "done";
  startsAt?: string;
  psychologist?: string;
}
export interface Journey {
  negotiation: { status: string; token: string | null } | null;
  docs: JourneyDoc[];
  released: boolean;
  /** Ausente sem a migration 0081 (a etapa não aparece). */
  anamnese?: JourneyAnamnese;
}

interface Row {
  child_id: string;
  tasks: TaskMap;
  appointment_id?: string | null;
  enrollment_negotiation: { status: string; token: string | null }[] | null;
}

/** Sem a migration 0078/0079, devolve vazio (nada fica travado). */
export async function journeys(
  childIds: string[],
): Promise<Map<string, Journey>> {
  const out = new Map<string, Journey>();
  if (!childIds.length) return out;
  const db = createAdminClient();
  let rows: Row[] | null = null;
  // Do banco mais novo para o mais antigo (0081 → 0079 → 0078).
  for (const cols of [
    "child_id, tasks, appointment_id, enrollment_negotiation(status, token)",
    "child_id, tasks, enrollment_negotiation(status, token)",
    "child_id, tasks",
  ]) {
    const r = await db
      .from("enrollment_process" as never)
      .select(cols)
      .in("child_id", childIds);
    if (!r.error) {
      rows = (r.data ?? []) as unknown as Row[];
      break;
    }
  }
  if (!rows) return out;

  for (const r of rows) {
    const tasks = r.tasks ?? {};
    const live =
      (r.enrollment_negotiation ?? []).find((n) => n.status !== "cancelada") ??
      null;
    out.set(r.child_id, {
      negotiation: live
        ? {
            status: live.status,
            token:
              live.status === "enviada" || live.status === "aceita"
                ? live.token
                : null,
          }
        : null,
      docs: DOCS.map((d) => ({
        key: d.key,
        label: d.label,
        hint: d.hint,
        familyNA: Boolean(d.familyNA),
        state: tasks[d.key]?.s ?? "pendente",
        files: (tasks[d.key]?.files ?? []).map((f) => f.name),
      })),
      released: fichasReleased(tasks),
      anamnese:
        r.appointment_id === undefined
          ? undefined
          : await anamneseOf(r.appointment_id, tasks),
    });
  }
  return out;
}

/** O aluno ainda espera o aceite da negociação (só quando a escola fez uma). */
export const waitsNegotiation = (j: Journey | undefined) =>
  Boolean(j?.negotiation && j.negotiation.status !== "aceita");

async function anamneseOf(
  appointmentId: string | null,
  tasks: TaskMap,
): Promise<JourneyAnamnese> {
  const a = await appointmentInfo(appointmentId);
  if (a && a.status !== "CANCELLED")
    return {
      state: a.status === "COMPLETED" ? "done" : "booked",
      startsAt: a.startsAt,
      psychologist: a.psychologist,
    };
  return { state: familyMayBook(tasks) ? "open" : "locked" };
}
