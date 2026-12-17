import "server-only";

import { prisma } from "@/lib/anamnese/db";
import { createAdminClient } from "@/lib/supabase/admin";

import { appointmentInfo, familyMayBook } from "./anamnese";
import {
  contractCleared,
  DOCS,
  factsOf,
  fichasReleased,
  fmtDateBR,
  taskState,
  transferDeadline,
  type TaskMap,
} from "./process";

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
  /** Explicação extra (botão de informação). */
  info?: string;
  /** Pode ser adiado: "ainda não foi emitido pela escola anterior". */
  later: boolean;
  /** Prazo de entrega se a família adiar (dd/mm/aaaa). */
  deadline?: string;
  /** A família já aceitou o prazo (quando adiou). */
  deferredAt?: string;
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
export interface JourneyDevolutiva {
  /** na: Educação Infantil (não tem devolutiva). */
  state: "na" | "locked" | "open" | "booked" | "done";
  startsAt?: string;
  psychologist?: string;
  meetUrl?: string | null;
}
export interface Journey {
  negotiation: { status: string; token: string | null } | null;
  docs: JourneyDoc[];
  released: boolean;
  /** Contrato enviado (marcado pela equipe): abre o agendamento da anamnese. */
  contrato: boolean;
  anamnese: JourneyAnamnese;
  devolutiva: JourneyDevolutiva;
}

interface Row {
  child_id: string;
  tasks: TaskMap;
  appointment_id: string | null;
  devolutiva_appointment_id: string | null;
  turma: string;
  enrollment_child: {
    turma: string | null;
    ano: string | null;
    submitted: Record<string, string> | null;
  } | null;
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
      "child_id, tasks, appointment_id, devolutiva_appointment_id, turma, enrollment_child(submitted, turma:data->cadastro_matricula->>turma, ano:data->cadastro_matricula->>ano_letivo), enrollment_negotiation(status, token)",
    )
    .in("child_id", childIds);
  if (error) return out;
  const rows = (data ?? []) as unknown as Row[];

  for (const r of rows) {
    const tasks = r.tasks ?? {};
    const facts = factsOf(
      r.enrollment_child?.submitted,
      r.enrollment_child?.turma,
      r.turma,
    );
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
        info: d.info,
        familyNA: Boolean(d.familyNA),
        later: Boolean(d.later),
        ...(d.later
          ? {
              deadline: fmtDateBR(
                transferDeadline(
                  r.enrollment_child?.ano ?? "",
                  tasks.transferencia_prazo?.at,
                ),
              ),
              deferredAt:
                tasks.transferencia_prazo?.s === "feito"
                  ? tasks.transferencia_prazo.at
                  : undefined,
            }
          : {}),
        state: taskState(d.key, tasks, facts),
        byFamily: tasks[d.key]?.by === "família",
        files: (tasks[d.key]?.files ?? []).map((f) => f.name),
      })),
      released: fichasReleased(tasks, facts),
      contrato: contractCleared(tasks),
      anamnese: await anamneseOf(r.appointment_id, tasks),
      devolutiva: await devolutivaOf(r, tasks),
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

async function devolutivaOf(
  r: Row,
  tasks: TaskMap,
): Promise<JourneyDevolutiva> {
  const turma = r.enrollment_child?.turma || r.turma || "";
  const facts = factsOf(r.enrollment_child?.submitted, turma);
  if (taskState("devolutiva", tasks, facts) === "na") return { state: "na" };
  if (r.devolutiva_appointment_id) {
    const a = await prisma.appointment
      .findUnique({
        where: { id: r.devolutiva_appointment_id },
        select: {
          status: true,
          startsAt: true,
          meetUrl: true,
          psychologist: { select: { name: true } },
        },
      })
      .catch(() => null);
    if (a && a.status !== "CANCELLED" && a.status !== "NO_SHOW")
      return {
        state: a.status === "COMPLETED" ? "done" : "booked",
        startsAt: a.startsAt.toISOString(),
        psychologist: a.psychologist.name,
        meetUrl: a.meetUrl,
      };
  }
  if (tasks.devolutiva?.s) return { state: "done" };
  return {
    state:
      tasks.sondagem?.s === "feito" && /^Junior\b/.test(turma)
        ? "open"
        : "locked",
  };
}
