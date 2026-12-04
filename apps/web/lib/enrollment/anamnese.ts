import "server-only";

import { after } from "next/server";

import { bookSlot } from "@/lib/anamnese/booking";
import { syncAppointmentNow } from "@/lib/anamnese/calendar-sync";
import { prisma } from "@/lib/anamnese/db";
import { processNotifications } from "@/lib/anamnese/notifications";
import { normPhone, similarName } from "@/lib/guardians/bank";
import { createAdminClient } from "@/lib/supabase/admin";

import { autoAdvance, factsOf, type TaskMap } from "./process";

/**
 * Anamnese ligada à matrícula (migration 0081): o processo guarda o id do
 * agendamento (`appointment_id`, da Central de Anamneses). Ao ligar, marca
 * "Anamnese agendada"; quando a psicóloga marca como realizada, marca
 * "Anamnese realizada"; cancelada, desfaz. A família agenda pelo link depois
 * do pagamento, ou antes se a equipe liberar (`tasks.anamnese_liberada`).
 */

export interface AnamneseInfo {
  id: string;
  code: string;
  startsAt: string;
  psychologist: string;
  segment: string;
  status: "CONFIRMED" | "CANCELLED" | "COMPLETED" | "NO_SHOW";
}

export interface ProcRow {
  id: string;
  organization_id: string;
  stage: string;
  tasks: TaskMap;
  turma: string;
  appointment_id: string | null;
  family_id: string;
  child_id: string;
  enrollment_family: { label: string; data: Record<string, unknown> } | null;
  enrollment_child: {
    data: Record<string, Record<string, unknown>>;
    submitted: Record<string, string>;
  } | null;
}

const PROC =
  "id, organization_id, stage, tasks, turma, appointment_id, family_id, child_id, enrollment_family(label, data), enrollment_child(data, submitted)";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Turma da ficha → segmento da anamnese (Infantil, Fundamental I, Fundamental II e Médio). */
export function segmentSlugForTurma(turma: string): string {
  const m = /^Junior\s*(\d+)/.exec(turma);
  if (!m) return "educacao-infantil";
  return Number(m[1]) <= 5 ? "fundamental-1" : "fundamental-2";
}

export async function segmentForTurma(
  turma: string,
): Promise<{ id: string; name: string } | null> {
  if (!turma) return null;
  return prisma.schoolSegment.findFirst({
    where: { slug: segmentSlugForTurma(turma), active: true, deletedAt: null },
    select: { id: true, name: true },
  });
}

export async function appointmentInfo(
  id: string | null | undefined,
): Promise<AnamneseInfo | null> {
  if (!id) return null;
  const a = await prisma.appointment
    .findUnique({
      where: { id },
      include: {
        psychologist: { select: { name: true } },
        segment: { select: { name: true } },
      },
    })
    .catch(() => null);
  if (!a) return null;
  return {
    id: a.id,
    code: a.code,
    startsAt: a.startsAt.toISOString(),
    psychologist: a.psychologist.name,
    segment: a.segment.name,
    status: a.status,
  };
}

export async function loadProc(
  where: { id: string } | { child_id: string } | { appointment_id: string },
): Promise<ProcRow | null> {
  const [k, v] = Object.entries(where)[0]!;
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(PROC)
    .eq(k, v)
    .maybeSingle();
  return (data as unknown as ProcRow | null) ?? null;
}

export function turmaOf(p: ProcRow): string {
  return (
    str(p.enrollment_child?.data?.cadastro_matricula?.turma) || p.turma || ""
  );
}

/** Grava tarefas/ligação e deixa o card andar sozinho (nunca volta). */
async function save(
  p: ProcRow,
  tasks: TaskMap,
  appointmentId: string | null,
): Promise<void> {
  const facts = factsOf(
    p.enrollment_child?.submitted,
    p.enrollment_child?.data?.cadastro_matricula?.turma,
    p.turma,
  );
  const stage = autoAdvance(p.stage, tasks, facts);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    tasks,
    appointment_id: appointmentId,
    updated_at: now,
  };
  if (stage !== p.stage) Object.assign(patch, { stage, moved_at: now });
  await createAdminClient()
    .from("enrollment_process" as never)
    .update(patch as never)
    .eq("id", p.id);
}

export async function linkAppointment(
  p: ProcRow,
  appointmentId: string,
  by: string,
): Promise<void> {
  const a = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { status: true },
  });
  const now = new Date().toISOString();
  const tasks: TaskMap = { ...(p.tasks ?? {}) };
  tasks.anamnese_agendada = { s: "feito", at: now, by };
  if (a?.status === "COMPLETED")
    tasks.anamnese_realizada = {
      s: "feito",
      at: now,
      by: "Central de Anamneses",
    };
  await save(p, tasks, appointmentId);
}

export async function unlinkAppointment(p: ProcRow): Promise<void> {
  const tasks: TaskMap = { ...(p.tasks ?? {}) };
  delete tasks.anamnese_agendada;
  delete tasks.anamnese_realizada;
  await save(p, tasks, null);
}

/** Chamado pela Central de Anamneses quando um agendamento muda (cancelado, realizado…). */
export async function syncFromAppointment(
  appointmentId: string,
): Promise<void> {
  try {
    const p = await loadProc({ appointment_id: appointmentId });
    if (!p) return;
    const a = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { status: true },
    });
    if (!a || a.status === "CANCELLED") return unlinkAppointment(p);
    const tasks: TaskMap = { ...(p.tasks ?? {}) };
    const now = new Date().toISOString();
    if (a.status === "COMPLETED" && !tasks.anamnese_realizada)
      tasks.anamnese_realizada = {
        s: "feito",
        at: now,
        by: "Central de Anamneses",
      };
    if (
      a.status !== "COMPLETED" &&
      tasks.anamnese_realizada?.by === "Central de Anamneses"
    )
      delete tasks.anamnese_realizada;
    await save(p, tasks, appointmentId);
  } catch (e) {
    console.error("anamnese→matrícula:", e instanceof Error ? e.message : e);
  }
}

/** Dados de contato para o agendamento, tirados da ficha. */
export function bookingContact(p: ProcRow): {
  guardianName: string;
  studentName: string;
  phone: string;
  email: string;
} {
  const fam = p.enrollment_family?.data ?? {};
  const kid = p.enrollment_child?.data ?? {};
  return {
    guardianName:
      str(fam.contato_nome) ||
      str(fam.fin_nome) ||
      str(p.enrollment_family?.label) ||
      "Responsável",
    studentName:
      str(kid.cadastro_matricula?.aluno_nome) ||
      str(kid.ficha_estudante?.aluno_nome),
    phone: normPhone(fam.fam_celular) || normPhone(fam.fin_celular),
    email: str(fam.fam_email) || str(fam.fin_email),
  };
}

/** Reserva o horário para a matrícula e liga. */
export async function bookForProcess(
  p: ProcRow,
  slotId: string,
  opts: { byStaff: boolean; by: string; ip?: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (p.appointment_id) {
    const cur = await appointmentInfo(p.appointment_id);
    if (cur && cur.status !== "CANCELLED")
      return { ok: false, error: "Esta matrícula já tem anamnese marcada." };
  }
  const turma = turmaOf(p);
  const seg = await segmentForTurma(turma);
  if (!seg)
    return { ok: false, error: "Defina a turma do aluno antes de agendar." };
  const c = bookingContact(p);
  if (!c.studentName)
    return { ok: false, error: "Falta o nome do aluno na ficha." };
  if (!c.phone || !c.email)
    return {
      ok: false,
      error: "Falta o celular ou o e-mail da família na Ficha 1.",
    };
  try {
    const appt = await bookSlot({
      slotId,
      segmentId: seg.id,
      ...c,
      studentClass: turma,
      byStaff: opts.byStaff,
      consentIp: opts.ip ?? null,
    });
    await linkAppointment(p, appt.id, opts.by);
    after(async () => {
      try {
        await syncAppointmentNow(appt.id);
        await processNotifications(10);
      } catch (e) {
        console.error("[matricula:anamnese:after]", e);
      }
    });
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error && e.message
          ? e.message
          : "Não foi possível agendar.",
    };
  }
}

/**
 * Agendamento feito pelo link público (/agendar): liga sozinho à matrícula
 * aberta do mesmo contato (celular ou e-mail) e com nome do aluno parecido.
 */
export async function autoLinkBooking(appointmentId: string): Promise<void> {
  try {
    const a = await prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!a) return;
    const { data } = await createAdminClient()
      .from("enrollment_process" as never)
      .select(PROC)
      .is("archived_at", null)
      .is("appointment_id", null)
      .order("created_at", { ascending: false })
      .limit(500);
    const phone = normPhone(a.phone);
    const email = a.email.trim().toLowerCase();
    const match = ((data ?? []) as unknown as ProcRow[]).filter((p) => {
      const fam = p.enrollment_family?.data ?? {};
      const sameContact =
        (phone &&
          [fam.fam_celular, fam.fin_celular].some(
            (x) => normPhone(x) === phone,
          )) ||
        (email &&
          [fam.fam_email, fam.fin_email].some(
            (x) => str(x).toLowerCase() === email,
          ));
      const kid = str(p.enrollment_child?.data?.cadastro_matricula?.aluno_nome);
      return sameContact && kid && similarName(kid, a.studentName);
    });
    if (match.length === 1)
      await linkAppointment(match[0]!, a.id, "agendamento pelo link");
  } catch (e) {
    console.error(
      "anamnese: ligação automática:",
      e instanceof Error ? e.message : e,
    );
  }
}

/** A família pode agendar pelo link: depois do pagamento, ou antes se a equipe liberou. */
export const familyMayBook = (tasks: TaskMap) =>
  Boolean(tasks.pagamento?.s === "feito" || tasks.anamnese_liberada);

/** Matrículas abertas sem anamnese (para o "Novo agendamento pela equipe"). */
export async function openProcessesForBooking(
  organizationId: string,
): Promise<{ id: string; label: string }[]> {
  const { data, error } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(PROC)
    .eq("organization_id", organizationId)
    .is("archived_at", null)
    .is("appointment_id", null)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) return [];
  return ((data ?? []) as unknown as ProcRow[])
    .map((p) => {
      const c = bookingContact(p);
      const turma = turmaOf(p);
      return {
        id: p.id,
        label: [
          c.studentName || "(aluno sem nome)",
          turma,
          `resp.: ${c.guardianName}`,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
