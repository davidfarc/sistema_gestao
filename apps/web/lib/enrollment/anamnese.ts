import "server-only";

import { after } from "next/server";

import { BookingError, bookSlot } from "@/lib/anamnese/booking";
import { syncAppointmentNow } from "@/lib/anamnese/calendar-sync";
import { prisma } from "@/lib/anamnese/db";
import { processNotifications } from "@/lib/anamnese/notifications";
import { normPhone, similarName } from "@/lib/guardians/bank";
import { createAdminClient } from "@/lib/supabase/admin";

import { type TaskMap } from "./process";
import { patchTasks } from "./process-auto";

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
  devolutiva_appointment_id: string | null;
  family_id: string;
  child_id: string;
  enrollment_family: { label: string; data: Record<string, unknown> } | null;
  enrollment_child: {
    data: Record<string, Record<string, unknown>>;
    submitted: Record<string, string>;
  } | null;
}

const PROC =
  "id, organization_id, stage, tasks, turma, appointment_id, devolutiva_appointment_id, family_id, child_id, enrollment_family(label, data), enrollment_child(data, submitted)";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Turma da ficha → segmento da anamnese (Infantil, Fundamental I ou Fundamental II, que inclui o antigo Médio). */
function segmentSlugForTurma(turma: string): string {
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
  where:
    | { id: string }
    | { child_id: string }
    | { appointment_id: string }
    | { devolutiva_appointment_id: string },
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

const realizada = { s: "feito" as const, by: "Central de Anamneses" };

/** Liga o agendamento à matrícula. Devolve uma mensagem se não deu (já tem outra). */
export async function linkAppointment(
  p: ProcRow,
  appointmentId: string,
  by: string,
): Promise<string | null> {
  const a = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { status: true },
  });
  if (!a || a.status === "CANCELLED" || a.status === "NO_SHOW")
    return "Esta anamnese foi cancelada ou a família não compareceu.";
  // A ligação antiga só vale se ainda estiver de pé (cancelada ou falta: troca).
  const old = p.appointment_id ? await appointmentInfo(p.appointment_id) : null;
  const stale =
    !old || old.status === "CANCELLED" || old.status === "NO_SHOW"
      ? p.appointment_id
      : null;
  const r = await patchTasks(
    p.id,
    (tasks, cur) => {
      if (
        cur.appointment_id &&
        cur.appointment_id !== appointmentId &&
        cur.appointment_id !== stale
      )
        return "Esta matrícula já tem outra anamnese ligada.";
      const now = new Date().toISOString();
      tasks.anamnese_agendada = { s: "feito", at: now, by };
      if (a.status === "COMPLETED")
        tasks.anamnese_realizada = { ...realizada, at: now };
      return { appointment_id: appointmentId };
    },
    { advance: true },
  );
  if (!r.ok) return r.error;
  return null;
}

export async function unlinkAppointment(p: ProcRow): Promise<void> {
  await patchTasks(p.id, (tasks) => {
    delete tasks.anamnese_agendada;
    delete tasks.anamnese_realizada;
    return { appointment_id: null };
  });
}

const DEVOLUTIVA_BY = "Central de Agendamentos";

/**
 * Chamado pela Central de Agendamentos quando um agendamento muda.
 * Anamnese: cancelada ou falta desliga (a família pode marcar de novo);
 * realizada marca "Anamnese realizada"; "prova de sondagem feita" marca a
 * Sondagem (e abre a devolutiva no link da família).
 * Devolutiva: marcada → "Devolutiva agendada"; realizada → "Devolutiva feita"
 * (o card vai para Concluído); cancelada ou falta desliga.
 */
export async function syncFromAppointment(
  appointmentId: string,
): Promise<void> {
  try {
    const a = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { status: true, sondagemAt: true },
    });
    const dev = await loadProc({ devolutiva_appointment_id: appointmentId });
    if (dev) {
      if (!a || a.status === "CANCELLED" || a.status === "NO_SHOW") {
        await patchTasks(dev.id, (tasks) => {
          if (tasks.devolutiva_agendada?.by === DEVOLUTIVA_BY)
            delete tasks.devolutiva_agendada;
          if (tasks.devolutiva?.by === DEVOLUTIVA_BY) delete tasks.devolutiva;
          return { devolutiva_appointment_id: null };
        });
        return;
      }
      await patchTasks(
        dev.id,
        (tasks) => {
          const now = new Date().toISOString();
          if (!tasks.devolutiva_agendada)
            tasks.devolutiva_agendada = {
              s: "feito",
              at: now,
              by: DEVOLUTIVA_BY,
            };
          if (a.status === "COMPLETED" && !tasks.devolutiva)
            tasks.devolutiva = { s: "feito", at: now, by: DEVOLUTIVA_BY };
          if (
            a.status !== "COMPLETED" &&
            tasks.devolutiva?.by === DEVOLUTIVA_BY
          )
            delete tasks.devolutiva;
        },
        { advance: true },
      );
      return;
    }
    const p = await loadProc({ appointment_id: appointmentId });
    if (!p) return;
    if (!a || a.status === "CANCELLED" || a.status === "NO_SHOW")
      return unlinkAppointment(p);
    await patchTasks(
      p.id,
      (tasks) => {
        const now = new Date().toISOString();
        if (a.status === "COMPLETED" && !tasks.anamnese_realizada)
          tasks.anamnese_realizada = { ...realizada, at: now };
        if (
          a.status !== "COMPLETED" &&
          tasks.anamnese_realizada?.by === realizada.by
        )
          delete tasks.anamnese_realizada;
        if (a.sondagemAt && !tasks.sondagem)
          tasks.sondagem = {
            s: "feito",
            at: a.sondagemAt.toISOString(),
            by: realizada.by,
          };
        if (!a.sondagemAt && tasks.sondagem?.by === realizada.by)
          delete tasks.sondagem;
      },
      { advance: true },
    );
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
    if (cur && cur.status !== "CANCELLED" && cur.status !== "NO_SHOW")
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
      ...(opts.byStaff ? {} : { kind: "ANAMNESE" as const }),
    });
    const linkError = await linkAppointment(p, appt.id, opts.by);
    after(async () => {
      try {
        await syncAppointmentNow(appt.id);
        await processNotifications(10);
      } catch (e) {
        console.error("[matricula:anamnese:after]", e);
      }
    });
    if (linkError)
      return {
        ok: false,
        error: `O horário foi reservado, mas não ficou ligado à matrícula (${linkError}) Confira em Novos alunos → Agendamentos.`,
      };
    return { ok: true };
  } catch (e) {
    if (!(e instanceof BookingError)) console.error("anamnese: agendar", e);
    return {
      ok: false,
      error:
        e instanceof BookingError
          ? e.message
          : "Não foi possível agendar. Tente de novo.",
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

/** A família pode agendar pelo link: com o contrato enviado (ou pago), ou antes se a equipe liberou. */
export const familyMayBook = (tasks: TaskMap) =>
  Boolean(
    tasks.contrato?.s === "feito" ||
    tasks.pagamento?.s === "feito" ||
    tasks.anamnese_liberada,
  );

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

/* ── Devolutiva (Fase 2): 30 min, online, agendada pela família pelo link ── */

const live = (s?: string) => s && s !== "CANCELLED" && s !== "NO_SHOW";

/** A devolutiva abre depois da prova de sondagem (só no Fundamental). */
export const devolutivaOpen = (p: ProcRow) =>
  p.tasks.sondagem?.s === "feito" && /^Junior\b/.test(turmaOf(p));

/** Psicóloga da anamnese (a devolutiva é preferencialmente com ela). */
export async function anamnesePsychologist(
  p: ProcRow,
): Promise<string | undefined> {
  if (!p.appointment_id) return undefined;
  const a = await prisma.appointment
    .findUnique({
      where: { id: p.appointment_id },
      select: { psychologistId: true },
    })
    .catch(() => null);
  return a?.psychologistId;
}

export async function bookDevolutivaForProcess(
  p: ProcRow,
  slotId: string,
  opts: { by: string; ip?: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!devolutivaOpen(p))
    return { ok: false, error: "A devolutiva ainda não está liberada." };
  if (p.devolutiva_appointment_id) {
    const cur = await prisma.appointment
      .findUnique({
        where: { id: p.devolutiva_appointment_id },
        select: { status: true },
      })
      .catch(() => null);
    if (live(cur?.status))
      return { ok: false, error: "A devolutiva já está marcada." };
  }
  const turma = turmaOf(p);
  const seg = await segmentForTurma(turma);
  if (!seg) return { ok: false, error: "Turma do aluno não definida." };
  const c = bookingContact(p);
  if (!c.studentName || !c.phone || !c.email)
    return {
      ok: false,
      error: "Falta o nome do aluno, o celular ou o e-mail na Ficha 1.",
    };
  try {
    const appt = await bookSlot({
      slotId,
      segmentId: seg.id,
      ...c,
      studentClass: turma,
      byStaff: false,
      consentIp: opts.ip ?? null,
      kind: "DEVOLUTIVA",
    });
    const r = await patchTasks(
      p.id,
      (tasks) => {
        tasks.devolutiva_agendada = {
          s: "feito",
          at: new Date().toISOString(),
          by: opts.by,
        };
        return { devolutiva_appointment_id: appt.id };
      },
      { advance: true },
    );
    after(async () => {
      try {
        await syncAppointmentNow(appt.id); // cria o evento com o Google Meet
        await processNotifications(10);
      } catch (e) {
        console.error("[matricula:devolutiva:after]", e);
      }
    });
    if (!r.ok)
      return {
        ok: false,
        error: `O horário foi reservado, mas não ficou ligado à matrícula (${r.error}). Fale com a secretaria.`,
      };
    return { ok: true };
  } catch (e) {
    if (!(e instanceof BookingError)) console.error("devolutiva: agendar", e);
    return {
      ok: false,
      error:
        e instanceof BookingError
          ? e.message
          : "Não foi possível agendar. Tente de novo.",
    };
  }
}
