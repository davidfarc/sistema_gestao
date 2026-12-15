import "server-only";

import { prisma } from "@/lib/anamnese/db";
import { sendPurpose } from "@/lib/meta/send";
import type { Purpose, Source } from "@/lib/meta/purposes";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  inWindow,
  planAppointment,
  planSteps,
  stepAllowed,
  stillRelevant,
  type PlanInput,
  type PlannedMessage,
} from "./family-plan";
import { familyPhone } from "./contact";
import { FORM_PATH } from "./forms";
import type { TaskMap } from "./process";

/**
 * Rotina da fila de WhatsApp da família (a cada 5 min, pelo cron do Worker):
 * 1) planeja as mensagens de cada matrícula aberta (a chave impede repetir);
 * 2) cancela lembretes de agendamentos remarcados ou cancelados;
 * 3) envia as que venceram, conferindo antes se ainda fazem sentido.
 * Só roda nas organizações que ligaram a fila (enrollment_message_setting).
 */

interface Row {
  id: string;
  organization_id: string;
  created_at: string;
  tasks: TaskMap;
  appointment_id: string | null;
  devolutiva_appointment_id: string | null;
  turma: string;
  family_id: string;
  enrollment_family: {
    token: string;
    label: string;
    data: Record<string, unknown>;
  } | null;
  enrollment_child: {
    data: Record<string, Record<string, unknown>>;
    submitted: Record<string, string>;
  } | null;
  enrollment_negotiation: { status: string }[] | null;
}

interface Msg {
  id: string;
  process_id: string;
  purpose: Purpose;
  key: string;
  payload: Record<string, string>;
  attempts: number;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const first = (s: string) => s.split(/\s+/)[0] ?? "";
const SEND_LIMIT = 25;
/** Mensagens de etapa (as que o planSteps cria); as demais são de agendamento. */
const STEP_PURPOSES = new Set<string>([
  "matricula_inicio",
  "ficha_cadastro",
  "ficha_estudante",
  "anamnese_liberada",
  "devolutiva_liberada",
  "transferencia_pendente",
]);

const toInput = (r: Row): PlanInput => ({
  id: r.id,
  createdAt: r.created_at,
  tasks: r.tasks ?? {},
  submitted: r.enrollment_child?.submitted ?? {},
  negotiationPending: (r.enrollment_negotiation ?? []).some(
    (n) => n.status !== "aceita" && n.status !== "cancelada",
  ),
  appointmentId: r.appointment_id,
  devolutivaAppointmentId: r.devolutiva_appointment_id,
  devolutivaOpen:
    r.tasks?.sondagem?.s === "feito" &&
    /^Junior\b/.test(
      str(r.enrollment_child?.data?.cadastro_matricula?.turma) || r.turma || "",
    ),
  turma:
    str(r.enrollment_child?.data?.cadastro_matricula?.turma) || r.turma || "",
  anoLetivo: str(r.enrollment_child?.data?.cadastro_matricula?.ano_letivo),
});

export async function runFamilyMessages(
  now = new Date(),
): Promise<{ planned: number; sent: number; failed: number }> {
  const db = createAdminClient();
  const { data: settings, error: setErr } = await db
    .from("enrollment_message_setting" as never)
    .select("organization_id, started_at")
    .eq("enabled", true);
  if (setErr) return { planned: 0, sent: 0, failed: 0 }; // migration 0085 ainda não aplicada
  const result = { planned: 0, sent: 0, failed: 0 };

  for (const s of (settings ?? []) as {
    organization_id: string;
    started_at: string | null;
  }[]) {
    const startedAt = s.started_at ?? now.toISOString();
    const { data } = await db
      .from("enrollment_process" as never)
      .select(
        "id, organization_id, created_at, tasks, appointment_id, devolutiva_appointment_id, turma, family_id, enrollment_family(token, label, data), enrollment_child(data, submitted), enrollment_negotiation(status)",
      )
      .eq("organization_id", s.organization_id)
      .is("archived_at", null)
      .neq("stage", "concluido");
    const rows = (data ?? []) as unknown as Row[];
    const byId = new Map(rows.map((r) => [r.id, r]));

    // 1) Planejamento.
    const planned: (PlannedMessage & { processId: string })[] = [];
    for (const r of rows)
      for (const m of planSteps(toInput(r), startedAt, now))
        if (stepAllowed(m.purpose, r.enrollment_family?.data))
          planned.push({ ...m, processId: r.id });

    // Agendamentos ligados: anamnese (na escola) e devolutiva (online, Meet).
    const procOf = new Map<string, Row>();
    for (const r of rows) {
      if (r.appointment_id) procOf.set(r.appointment_id, r);
      if (r.devolutiva_appointment_id)
        procOf.set(r.devolutiva_appointment_id, r);
    }
    const appts = procOf.size
      ? await prisma.appointment
          .findMany({
            where: { id: { in: [...procOf.keys()] } },
            select: {
              id: true,
              kind: true,
              meetUrl: true,
              startsAt: true,
              createdAt: true,
              status: true,
              psychologist: { select: { name: true } },
            },
          })
          .catch(() => [])
      : [];
    const wantedAppt = new Set<string>();
    for (const a of appts) {
      const r = procOf.get(a.id);
      if (!r || a.createdAt.toISOString() < startedAt) continue;
      const dev = a.kind === "DEVOLUTIVA";
      // Devolutiva: espera o link do Meet (até 30 min) para a confirmação já levar o link.
      if (
        dev &&
        !a.meetUrl &&
        now.getTime() - a.createdAt.getTime() < 30 * 60_000
      ) {
        wantedAppt.add(`${r.id}:ag:${a.id}:`); // não cancela o que já existe

        continue;
      }
      for (const m of planAppointment(
        r.id,
        {
          id: a.id,
          startsAt: a.startsAt,
          createdAt: a.createdAt,
          status: a.status,
          psychologist: first(a.psychologist.name),
          kind: dev ? "devolutiva" : "anamnese",
          location: dev
            ? a.meetUrl
              ? `online, pelo Google Meet: ${a.meetUrl}`
              : "online, pelo Google Meet (o link está na página da matrícula)"
            : "na escola",
        },
        now,
      )) {
        planned.push({ ...m, processId: r.id });
        wantedAppt.add(m.key);
      }
    }
    if (planned.length) {
      const { data: ins } = await db
        .from("enrollment_message" as never)
        .upsert(
          planned.map((m) => ({
            organization_id: s.organization_id,
            process_id: m.processId,
            purpose: m.purpose,
            key: m.key,
            due_at: m.dueAt.toISOString(),
            payload: m.payload ?? {},
          })) as never,
          { onConflict: "key", ignoreDuplicates: true },
        )
        .select("id");
      result.planned += (ins ?? []).length;
    }

    // 2) Lembretes de agendamento que não valem mais (remarcado, cancelado, realizado).
    const { data: pendAppt } = await db
      .from("enrollment_message" as never)
      .select("id, key")
      .eq("organization_id", s.organization_id)
      .eq("status", "pendente")
      .like("key", "%:ag:%");
    const stale = ((pendAppt ?? []) as { id: string; key: string }[])
      .filter(
        (m) =>
          !wantedAppt.has(m.key) &&
          ![...wantedAppt].some((w) => w.endsWith(":") && m.key.startsWith(w)),
      )
      .map((m) => m.id);
    if (stale.length)
      await db
        .from("enrollment_message" as never)
        .update({
          status: "cancelada",
          note: "agendamento remarcado ou cancelado",
          updated_at: now.toISOString(),
        } as never)
        .in("id", stale);

    // 3) Envio das que venceram.
    const { data: due } = await db
      .from("enrollment_message" as never)
      .select("id, process_id, purpose, key, payload, attempts")
      .eq("organization_id", s.organization_id)
      .eq("status", "pendente")
      .lte("due_at", now.toISOString())
      .order("due_at")
      .limit(SEND_LIMIT);
    for (const m of (due ?? []) as Msg[]) {
      const r = byId.get(m.process_id);
      const set = (patch: Record<string, unknown>) =>
        db
          .from("enrollment_message" as never)
          .update({ ...patch, updated_at: new Date().toISOString() } as never)
          .eq("id", m.id);
      if (!r) {
        await set({
          status: "cancelada",
          note: "matrícula arquivada ou concluída",
        });
        continue;
      }
      // Mensagem de etapa que entrou na fila antes de a família ganhar o fluxo
      // reduzido (importadas): não sai.
      if (
        STEP_PURPOSES.has(m.purpose) &&
        !stepAllowed(m.purpose, r.enrollment_family?.data)
      ) {
        await set({
          status: "cancelada",
          note: "família só com mensagens do agendamento",
        });
        continue;
      }
      if (!stillRelevant(m.purpose, toInput(r))) {
        await set({
          status: "ignorada",
          note: "a família já seguiu para a próxima etapa",
        });
        continue;
      }
      if (!inWindow(m.purpose, m.key, now)) continue; // espera o horário
      const fam = r.enrollment_family;
      const kid = r.enrollment_child?.data ?? {};
      const phone = familyPhone(fam?.data);
      if (!fam?.token || !phone) {
        await set({
          status: "erro",
          note: "família sem celular na ficha",
          attempts: m.attempts + 1,
        });
        result.failed++;
        continue;
      }
      const responsavel =
        str(fam.data?.contato_nome) ||
        str(fam.data?.fin_nome) ||
        str(fam.data?.mae_nome) ||
        str(fam.label);
      const aluno =
        str(kid.cadastro_matricula?.aluno_nome) ||
        str(kid.ficha_estudante?.aluno_nome);
      const path =
        m.purpose === "ficha_estudante"
          ? (FORM_PATH.ficha_estudante ?? "")
          : "";
      const hasButton = !m.purpose.startsWith("agendamento_");
      const res = await sendPurpose({
        organizationId: s.organization_id,
        purpose: m.purpose,
        phone,
        values: {
          ...(m.payload as Partial<Record<Source, string>>),
          responsavel: first(responsavel),
          aluno: first(aluno),
        },
        buttonSuffix: hasButton ? `${fam.token}${path}` : "",
        familyId: r.family_id,
      });
      if (res.ok) {
        await set({
          status: "enviada",
          sent_at: new Date().toISOString(),
          attempts: m.attempts + 1,
          note: null,
        });
        result.sent++;
      } else {
        // Sem template escolhido: não adianta tentar de novo.
        const noTemplate = res.error.startsWith("Nenhum template");
        const give = noTemplate || m.attempts + 1 >= 3;
        await set({
          status: give ? "erro" : "pendente",
          note: res.error.slice(0, 300),
          attempts: m.attempts + 1,
          ...(give
            ? {}
            : { due_at: new Date(now.getTime() + 15 * 60_000).toISOString() }),
        });
        result.failed++;
      }
    }
  }
  return result;
}
