"use server";

import { publicDates, publicSlots } from "@/lib/anamnese/public-availability";
import { createAdminClient } from "@/lib/supabase/admin";

import { actorName, requireEnrollmentActor } from "./access";
import {
  appointmentInfo,
  bookForProcess,
  familyMayBook,
  linkAppointment,
  loadProc,
  segmentForTurma,
  turmaOf,
  unlinkAppointment,
  type AnamneseInfo,
  type ProcRow,
} from "./anamnese";
import { patchTasks } from "./process-auto";

/** Anamnese no card da matrícula (lado da equipe). */

type R = { ok: true } | { ok: false; error: string };

async function mine(
  processId: string,
): Promise<{ p: ProcRow; userId: string } | null> {
  const actor = await requireEnrollmentActor();
  const p = await loadProc({ id: processId });
  return p && p.organization_id === actor.organizationId
    ? { p, userId: actor.userId as string }
    : null;
}

export interface ProcessAnamnese {
  appointment: AnamneseInfo | null;
  segment: { id: string; name: string } | null;
  released: boolean;
  familyMayBook: boolean;
}

export async function processAnamnese(
  processId: string,
): Promise<ProcessAnamnese | null> {
  const m = await mine(processId);
  if (!m) return null;
  const appointment = await appointmentInfo(m.p.appointment_id);
  return {
    appointment:
      appointment &&
      appointment.status !== "CANCELLED" &&
      appointment.status !== "NO_SHOW"
        ? appointment
        : null,
    segment: await segmentForTurma(turmaOf(m.p)),
    released: Boolean(m.p.tasks?.anamnese_liberada),
    familyMayBook: familyMayBook(m.p.tasks ?? {}),
  };
}

export async function anamneseDates(
  processId: string,
  month: string,
): Promise<string[]> {
  const m = await mine(processId);
  if (!m || !/^\d{4}-\d{2}$/.test(month)) return [];
  const seg = await segmentForTurma(turmaOf(m.p));
  return seg ? publicDates(seg.id, month) : [];
}

export async function anamneseSlots(processId: string, date: string) {
  const m = await mine(processId);
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const seg = await segmentForTurma(turmaOf(m.p));
  return seg ? publicSlots(seg.id, date) : [];
}

export async function staffBookAnamnese(
  processId: string,
  slotId: string,
): Promise<R> {
  const m = await mine(processId);
  if (!m) return { ok: false, error: "Matrícula não encontrada." };
  return bookForProcess(m.p, slotId, {
    byStaff: true,
    by: await actorName(m.userId),
  });
}

/** Liga uma anamnese já marcada (ex.: pelo link /agendar) a esta matrícula. */
export async function linkExistingAnamnese(
  processId: string,
  appointmentId: string,
): Promise<R> {
  const m = await mine(processId);
  if (!m) return { ok: false, error: "Matrícula não encontrada." };
  const a = await appointmentInfo(appointmentId);
  if (!a || a.status === "CANCELLED" || a.status === "NO_SHOW")
    return {
      ok: false,
      error: "Agendamento não encontrado, cancelado ou com falta da família.",
    };
  const { data: other } = await createAdminClient()
    .from("enrollment_process" as never)
    .select("id")
    .eq("appointment_id", appointmentId)
    .neq("id", processId)
    .maybeSingle();
  if (other)
    return {
      ok: false,
      error: "Esta anamnese já está ligada a outra matrícula.",
    };
  const error = await linkAppointment(
    m.p,
    appointmentId,
    await actorName(m.userId),
  );
  return error ? { ok: false, error } : { ok: true };
}

export async function unlinkAnamnese(processId: string): Promise<R> {
  const m = await mine(processId);
  if (!m) return { ok: false, error: "Matrícula não encontrada." };
  await unlinkAppointment(m.p);
  return { ok: true };
}

/** Deixa a família agendar pelo link antes do pagamento (casos combinados com a escola). */
export async function setAnamneseReleased(
  processId: string,
  on: boolean,
): Promise<R> {
  const m = await mine(processId);
  if (!m) return { ok: false, error: "Matrícula não encontrada." };
  const by = await actorName(m.userId);
  const r = await patchTasks(m.p.id, (tasks) => {
    if (on)
      tasks.anamnese_liberada = {
        s: "feito",
        at: new Date().toISOString(),
        by,
      };
    else delete tasks.anamnese_liberada;
  });
  return r.ok ? { ok: true } : r;
}
