"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/anamnese/db";
import { ActionError, requireUserForAction } from "@/lib/anamnese/auth";
import { audit } from "@/lib/anamnese/audit";
import { run, str, type ActionState } from "@/lib/anamnese/action";
import { bookSlot, cancelAppointment, rescheduleAppointment } from "@/lib/anamnese/booking";
import { assertCanManageAppointment } from "@/lib/anamnese/rbac";
import { getSettings } from "@/lib/anamnese/settings";
import { retryEvent, syncAppointmentNow } from "@/lib/anamnese/calendar-sync";
import { processNotifications } from "@/lib/anamnese/notifications";
import { emailSchema, idSchema, nameSchema, optionalClassSchema, phoneSchema } from "@/lib/anamnese/validation";
import { requireActor } from "@/lib/actor";
import { canManageEnrollment } from "@/lib/enrollment/access";
import { bookingContact, linkAppointment, loadProc, syncFromAppointment, turmaOf } from "@/lib/enrollment/anamnese";

function refresh() {
  for (const p of ["/novos-alunos", "/novos-alunos/agendamentos", "/novos-alunos/agenda", "/novos-alunos/disponibilidade"]) revalidatePath(p);
}

/** Sincroniza com o Google e envia e-mails após a resposta; falhas ficam na fila para o cron. */
function background(appointmentId: string) {
  after(async () => {
    try {
      await syncAppointmentNow(appointmentId);
      await processNotifications(10);
    } catch (e) {
      console.error("[appointment:after]", e);
    }
  });
}

async function loadManaged(fd: FormData) {
  const me = await requireUserForAction(["ADMIN", "COORDINATION", "PSYCHOLOGIST"]);
  const appt = await prisma.appointment.findUnique({ where: { id: idSchema.parse(str(fd, "appointmentId")) } });
  if (!appt) throw new ActionError("Agendamento não encontrado.");
  assertCanManageAppointment(me, appt, await getSettings());
  return { me, appt };
}

export async function cancelAppointmentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadManaged(fd);
    const reason = str(fd, "reason").slice(0, 300);
    await cancelAppointment({ appointmentId: appt.id, byUserId: me.id, reason: reason || null });
    await audit({ userId: me.id, action: "APPOINTMENT_CANCELLED", entityType: "Appointment", entityId: appt.id, details: { code: appt.code, reason } });
    background(appt.id);
    await syncFromAppointment(appt.id); // card da matrícula ligado a esta anamnese
    refresh();
    return { ok: true, message: "Agendamento cancelado e horário liberado." };
  });
}

export async function rescheduleAppointmentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadManaged(fd);
    const newSlotId = idSchema.parse(str(fd, "newSlotId"));
    await rescheduleAppointment({ appointmentId: appt.id, newSlotId, byUserId: me.id });
    await audit({ userId: me.id, action: "APPOINTMENT_RESCHEDULED", entityType: "Appointment", entityId: appt.id, details: { code: appt.code, newSlotId } });
    background(appt.id);
    await syncFromAppointment(appt.id); // card da matrícula ligado a esta anamnese
    refresh();
    return { ok: true, message: "Agendamento remarcado. A família será avisada por e-mail." };
  });
}

const editSchema = z.object({
  guardianName: nameSchema("responsável"),
  studentName: nameSchema("aluno"),
  studentClass: optionalClassSchema,
  phone: phoneSchema,
  email: emailSchema,
  status: z.enum(["CONFIRMED", "COMPLETED", "NO_SHOW"]).optional(),
});

export async function updateAppointmentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadManaged(fd);
    if (appt.status === "CANCELLED") throw new ActionError("Agendamentos cancelados não podem ser editados.");
    const d = editSchema.parse({
      guardianName: str(fd, "guardianName"), studentName: str(fd, "studentName"), studentClass: str(fd, "studentClass"),
      phone: str(fd, "phone"), email: str(fd, "email"), status: str(fd, "status") || undefined,
    });
    await prisma.$transaction([
      prisma.appointment.update({ where: { id: appt.id }, data: d }),
      // os dados administrativos do evento no Google mudaram: reenviar
      prisma.googleCalendarEvent.updateMany({ where: { appointmentId: appt.id }, data: { status: "PENDING", attempts: 0, nextAttemptAt: null } }),
    ]);
    await audit({ userId: me.id, action: "APPOINTMENT_UPDATED", entityType: "Appointment", entityId: appt.id, details: { code: appt.code, status: d.status } });
    background(appt.id);
    await syncFromAppointment(appt.id); // card da matrícula ligado a esta anamnese
    refresh();
    return { ok: true, message: "Agendamento atualizado." };
  });
}

/**
 * Botões da psicóloga (salvam no clique): tipo (anamnese ou devolutiva),
 * situação (confirmado, realizado, não compareceu) e "prova de sondagem feita".
 * Na Educação Infantil não há devolutiva nem sondagem.
 */
export async function quickAppointmentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const { me, appt } = await loadManaged(fd);
    if (appt.status === "CANCELLED") throw new ActionError("Agendamento cancelado: não dá para mudar.");
    const seg = await prisma.schoolSegment.findUnique({ where: { id: appt.segmentId }, select: { slug: true } });
    const infantil = seg?.slug === "educacao-infantil";
    const field = str(fd, "field");
    const value = str(fd, "value");
    const data: { kind?: "ANAMNESE" | "DEVOLUTIVA"; status?: "CONFIRMED" | "COMPLETED" | "NO_SHOW"; sondagemAt?: Date | null } = {};
    let message = "Salvo.";
    if (field === "kind") {
      const kind = z.enum(["ANAMNESE", "DEVOLUTIVA"]).parse(value);
      if (kind === "DEVOLUTIVA" && infantil) throw new ActionError("Na Educação Infantil não há devolutiva.");
      data.kind = kind;
      if (kind === "DEVOLUTIVA") data.sondagemAt = null;
      message = kind === "DEVOLUTIVA" ? "Marcado como devolutiva." : "Marcado como anamnese.";
    } else if (field === "status") {
      data.status = z.enum(["CONFIRMED", "COMPLETED", "NO_SHOW"]).parse(value);
      if (data.status !== "COMPLETED") data.sondagemAt = null;
      message = { CONFIRMED: "Situação: confirmado.", COMPLETED: "Situação: realizado.", NO_SHOW: "Situação: não compareceu." }[data.status];
    } else if (field === "sondagem") {
      if (infantil) throw new ActionError("Na Educação Infantil não há prova de sondagem.");
      if (appt.kind !== "ANAMNESE" || appt.status !== "COMPLETED")
        throw new ActionError("Marque a anamnese como realizada antes da prova de sondagem.");
      data.sondagemAt = value === "1" ? new Date() : null;
      message = value === "1" ? "Prova de sondagem feita: a devolutiva abre no link da família." : "Prova de sondagem desmarcada.";
    } else throw new ActionError("Ação inválida.");
    await prisma.$transaction([
      prisma.appointment.update({ where: { id: appt.id }, data }),
      ...(data.kind || data.status
        ? [prisma.googleCalendarEvent.updateMany({ where: { appointmentId: appt.id, status: { not: "CANCELLED" } }, data: { status: "PENDING", attempts: 0, nextAttemptAt: null } })]
        : []),
    ]);
    await audit({ userId: me.id, action: "APPOINTMENT_UPDATED", entityType: "Appointment", entityId: appt.id, details: { code: appt.code, [field]: value } });
    if (data.kind || data.status) background(appt.id);
    await syncFromAppointment(appt.id);
    refresh();
    return { ok: true, message };
  });
}

/** Agendamento feito pela equipe (por telefone/presencial). Ignora antecedência mínima. */
export async function createAppointmentByStaffAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await requireUserForAction(["ADMIN", "COORDINATION"]);
    const slotId = idSchema.parse(str(fd, "slotId"));
    const slot = await prisma.availabilitySlot.findUnique({ where: { id: slotId } });
    if (!slot) throw new ActionError("Horário não encontrado.");
    // Matrícula escolhida no formulário: os dados vêm da ficha (o que for digitado prevalece)
    // e a anamnese entra no card dela.
    const processId = str(fd, "processId");
    const p = processId ? await loadProc({ id: processId }).catch(() => null) : null;
    if (processId) {
      const actor = await requireActor().catch(() => null);
      if (!p || !canManageEnrollment(actor) || p.organization_id !== actor?.organizationId)
        throw new ActionError("Matrícula não encontrada.");
    }
    if (p?.appointment_id) throw new ActionError("Esta matrícula já tem anamnese ligada. Veja no card da matrícula.");
    const fromFicha = p ? { ...bookingContact(p), studentClass: turmaOf(p) } : null;
    const pick = (k: "guardianName" | "studentName" | "studentClass" | "phone" | "email") => str(fd, k) || fromFicha?.[k] || "";
    const d = editSchema.omit({ status: true }).parse({
      guardianName: pick("guardianName"), studentName: pick("studentName"), studentClass: pick("studentClass"),
      phone: pick("phone"), email: pick("email"),
    });
    const appt = await bookSlot({ slotId, segmentId: slot.segmentId, ...d, byStaff: true });
    await audit({ userId: me.id, action: "APPOINTMENT_CREATED_BY_STAFF", entityType: "Appointment", entityId: appt.id, details: { code: appt.code } });
    const linkError = p ? await linkAppointment(p, appt.id, me.name || "equipe") : null;
    background(appt.id);
    refresh();
    if (linkError) return { ok: true, message: `Agendamento criado: ${appt.code}. Não ficou ligado à matrícula: ${linkError}` };
    return { ok: true, message: `Agendamento criado: ${appt.code}.` };
  });
}

export async function retrySyncAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await requireUserForAction(["ADMIN", "PSYCHOLOGIST", "COORDINATION"]);
    const ev = await prisma.googleCalendarEvent.findUniqueOrThrow({ where: { id: idSchema.parse(str(fd, "eventId")) }, include: { appointment: true } });
    assertCanManageAppointment(me, ev.appointment, await getSettings());
    const result = await retryEvent(ev.id);
    refresh();
    return result === "failed"
      ? { ok: false, error: "A sincronização falhou novamente. Veja o detalhe do erro no agendamento." }
      : { ok: true, message: result === "skipped" ? "Aguardando conexão com o Google." : "Sincronizado com o Google Agenda." };
  });
}

export async function retryNotificationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await requireUserForAction(["ADMIN"]);
    await prisma.notification.update({
      where: { id: idSchema.parse(str(fd, "notificationId")) },
      data: { status: "PENDING", attempts: 0, scheduledFor: new Date(), lastError: null },
    });
    const r = await processNotifications(5);
    revalidatePath("/novos-alunos/configuracoes");
    return { ok: true, message: r.mailConfigured ? "Reenvio solicitado." : "Envio de e-mail ainda não ativado: permanece na fila." };
  });
}
