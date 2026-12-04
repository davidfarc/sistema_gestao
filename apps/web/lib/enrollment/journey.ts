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
  /** Marcado pela própria família (só assim ela pode desfazer). */
  byFamily: boolean;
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
  /** Contrato enviado (marcado pela equipe): abre o agendamento da anamnese. */
  contrato: boolean;
  anamnese: JourneyAnamnese;
}

interface Row {
  child_id: string;
  tasks: TaskMap;
  appointment_id: string | null;
  enrollment_negotiation: { status: string; token: string | null }[] | null;
}

/** Caminho da família por filho (negociação, documentos, fichas, anamnese). */
export async function journeys(
  childIds: string[],
): Promise<Map<string, Journey>> {
  const out = new Map<string, Journey>();
  if (!childIds.length) return out;
  const db = createAdminClient();
  const { data, error } = await db
    .from("enrollment_process" as never)
    .select(
      "child_id, tasks, appointment_id, enrollment_negotiation(status, token)",
    )
    .in("child_id", childIds);
  if (error) return out;
  const rows = (data ?? []) as unknown as Row[];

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
        byFamily: tasks[d.key]?.by === "família",
        files: (tasks[d.key]?.files ?? []).map((f) => f.name),
      })),
      released: fichasReleased(tasks),
      contrato: tasks.contrato?.s === "feito",
      anamnese: await anamneseOf(r.appointment_id, tasks),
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
  if (a && a.status !== "CANCELLED" && a.status !== "NO_SHOW")
    return {
      state: a.status === "COMPLETED" ? "done" : "booked",
      startsAt: a.startsAt,
      psychologist: a.psychologist,
    };
  // Marcada à mão pela equipe (sem agendamento ligado).
  if (tasks.anamnese_realizada?.s) return { state: "done" };
  if (tasks.anamnese_agendada?.s) return { state: "booked" };
  return { state: familyMayBook(tasks) ? "open" : "locked" };
}
