import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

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
export interface Journey {
  negotiation: { status: string; token: string | null } | null;
  docs: JourneyDoc[];
  released: boolean;
}

interface Row {
  child_id: string;
  tasks: TaskMap;
  enrollment_negotiation: { status: string; token: string | null }[] | null;
}

/** Sem a migration 0078/0079, devolve vazio (nada fica travado). */
export async function journeys(
  childIds: string[],
): Promise<Map<string, Journey>> {
  const out = new Map<string, Journey>();
  if (!childIds.length) return out;
  const db = createAdminClient();
  let rows: Row[] = [];
  const full = await db
    .from("enrollment_process" as never)
    .select("child_id, tasks, enrollment_negotiation(status, token)")
    .in("child_id", childIds);
  if (full.error) {
    const basic = await db
      .from("enrollment_process" as never)
      .select("child_id, tasks")
      .in("child_id", childIds);
    if (basic.error) return out;
    rows = ((basic.data ?? []) as unknown as Row[]).map((r) => ({
      ...r,
      enrollment_negotiation: null,
    }));
  } else rows = (full.data ?? []) as unknown as Row[];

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
    });
  }
  return out;
}

/** O aluno ainda espera o aceite da negociação (só quando a escola fez uma). */
export const waitsNegotiation = (j: Journey | undefined) =>
  Boolean(j?.negotiation && j.negotiation.status !== "aceita");
