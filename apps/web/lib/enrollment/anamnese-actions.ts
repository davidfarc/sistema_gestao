"use server";

import { publicDates, publicSlots } from "@/lib/anamnese/public-availability";
import { createAdminClient } from "@/lib/supabase/admin";

import { requireEnrollmentActor } from "./access";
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

/** Anamnese no card da matrícula (lado da equipe). */

type R = { ok: true } | { ok: false; error: string };

async function who(userId: string): Promise<string> {
  const { data } = await createAdminClient()
    .from("app_user")
    .select("name, email")
    .eq("id", userId)
    .maybeSingle();
  const u = data as { name: string | null; email: string | null } | null;
  return u?.name || u?.email || "equipe";
}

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
      appointment && appointment.status !== "CANCELLED" ? appointment : null,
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
    by: await who(m.userId),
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
  if (!a || a.status === "CANCELLED")
    return { ok: false, error: "Agendamento não encontrado ou cancelado." };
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
  await linkAppointment(m.p, appointmentId, await who(m.userId));
  return { ok: true };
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
  const tasks = { ...(m.p.tasks ?? {}) };
  if (on)
    tasks.anamnese_liberada = {
      s: "feito",
      at: new Date().toISOString(),
      by: await who(m.userId),
    };
  else delete tasks.anamnese_liberada;
  const { error } = await createAdminClient()
    .from("enrollment_process" as never)
    .update({ tasks, updated_at: new Date().toISOString() } as never)
    .eq("id", m.p.id);
  return error ? { ok: false, error: error.message } : { ok: true };
}
