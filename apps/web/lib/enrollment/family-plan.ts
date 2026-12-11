/**
 * Plano das mensagens automáticas de WhatsApp para a família (fila da
 * matrícula, migration 0085). Só regras, sem banco: dado o estado da matrícula,
 * diz quais mensagens deveriam existir e quando saem. A "chave" de cada uma
 * impede que a mesma mensagem seja enviada duas vezes.
 *
 * Regras (pedido do David, dez/2026):
 *  - Etapa concluída e a família não seguiu em 30 min → manda o link da
 *    próxima etapa (Ficha 1 depois dos documentos, Ficha 2 depois da Ficha 1).
 *  - "Contrato" marcado → "anamnese liberada", na hora. Daí em diante só saem
 *    mensagens da anamnese (e da devolutiva): nada de link de documentos ou de
 *    fichas, mesmo que elas não tenham sido enviadas pelo link.
 *  - Parada 2 dias úteis numa etapa → um lembrete por etapa, em horário comercial.
 *  - Agendamento: confirmação; lembrete na véspera às 18h, no dia às 7h e
 *    1 hora antes. Remarcar ou cancelar desfaz os lembretes pendentes.
 */

import { businessDaysBetween } from "@ecco/core";

import type { Purpose } from "@/lib/meta/purposes";

import {
  anamneseOpen,
  docResolved,
  fichasReleased,
  DOCS,
  transferDeadline,
  transferReminders,
  type TaskMap,
} from "./process.ts";

export interface PlanInput {
  id: string;
  createdAt: string;
  tasks: TaskMap;
  submitted: Record<string, string>;
  negotiationPending: boolean;
  appointmentId: string | null;
  /** Devolutiva liberada (prova de sondagem feita, Fundamental). */
  devolutivaOpen?: boolean;
  devolutivaAppointmentId?: string | null;
  /** Turma (decide os documentos do Junior 2 em diante). */
  turma?: string;
  /** Ano letivo da matrícula (prazo da transferência definitiva). */
  anoLetivo?: string;
}

const factsOfPlan = (p: PlanInput): Record<string, string> =>
  p.turma ? { turma: p.turma } : {};

/** Transferência definitiva adiada pela família e ainda não entregue. */
const transferPending = (p: PlanInput) =>
  p.tasks.transferencia_prazo?.s === "feito" && !docResolvedNow(p);
const docResolvedNow = (p: PlanInput) =>
  // Sem o aceite do prazo: entregue, "não se aplica" ou fora do Junior 2+.
  docResolved(
    "doc_historico",
    { ...p.tasks, transferencia_prazo: {} },
    factsOfPlan(p),
  );

export interface PlannedMessage {
  purpose: Purpose;
  key: string;
  dueAt: Date;
  payload?: Record<string, string>;
}

export interface AppointmentLite {
  id: string;
  startsAt: Date;
  createdAt: Date;
  status: string;
  psychologist: string;
  /** anamnese ou devolutiva */
  kind: string;
  location: string;
}

const HOUR = 3_600_000;
/** Recife não tem horário de verão: UTC-3 o ano todo. */
const OFFSET = -3 * HOUR;
const local = (d: Date) => new Date(d.getTime() + OFFSET);
/** Data/hora em Recife (ano, mês 0-11, dia, hora) → instante. */
const recifeAt = (y: number, m: number, day: number, h: number) =>
  new Date(Date.UTC(y, m, day, h) - OFFSET);

const max = (...xs: (string | undefined | null)[]) =>
  xs.reduce<string>((a, b) => (b && b > a ? b : a), "");

/**
 * Matrículas que chegaram já em andamento (importadas do CRM) recebem só as
 * mensagens da anamnese: o link para agendar e, pelo agendamento, a
 * confirmação e os lembretes. Links de etapa e lembretes de parada não saem.
 * Marca: data.mensagens = "so_anamnese" na família.
 */
export const ONLY_ANAMNESE = "so_anamnese";
export function stepAllowed(
  purpose: Purpose,
  familyData: Record<string, unknown> | null | undefined,
): boolean {
  if (familyData?.mensagens !== ONLY_ANAMNESE) return true;
  return purpose === "anamnese_liberada";
}

/** Etapa em que a família está agora (para o link e o lembrete). */
export function familyStep(p: PlanInput): Purpose | null {
  if (anamneseOpen(p.tasks)) {
    if (!p.appointmentId) return "anamnese_liberada";
    if (p.devolutivaOpen && !p.devolutivaAppointmentId)
      return "devolutiva_liberada";
    return null;
  }
  if (p.negotiationPending) return null;
  if (!fichasReleased(p.tasks, factsOfPlan(p))) return "matricula_inicio";
  if (!p.submitted.cadastro_matricula) return "ficha_cadastro";
  if (!p.submitted.ficha_estudante) return "ficha_estudante";
  if (p.tasks.contrato?.s === "feito" && !p.appointmentId)
    return "anamnese_liberada";
  if (p.devolutivaOpen && !p.devolutivaAppointmentId)
    return "devolutiva_liberada";
  return null;
}

/** A mensagem ainda faz sentido agora? (a família pode ter seguido sozinha) */
export function stillRelevant(purpose: Purpose, p: PlanInput): boolean {
  // Com a anamnese aberta, documentos e fichas não são mais pedidos.
  if (
    anamneseOpen(p.tasks) &&
    (purpose === "matricula_inicio" ||
      purpose === "ficha_cadastro" ||
      purpose === "ficha_estudante")
  )
    return false;
  switch (purpose) {
    case "matricula_inicio":
      return !p.negotiationPending && !fichasReleased(p.tasks, factsOfPlan(p));
    case "ficha_cadastro":
      return !p.negotiationPending && !p.submitted.cadastro_matricula;
    case "ficha_estudante":
      return !p.negotiationPending && !p.submitted.ficha_estudante;
    case "anamnese_liberada":
      return !p.appointmentId;
    case "devolutiva_liberada":
      return Boolean(p.devolutivaOpen) && !p.devolutivaAppointmentId;
    case "transferencia_pendente":
      return transferPending(p);
    default:
      return true;
  }
}

/** Mensagens de etapa (próximo link, anamnese liberada e lembrete de parada). */
export function planSteps(
  p: PlanInput,
  startedAt: string,
  now: Date,
): PlannedMessage[] {
  const out: PlannedMessage[] = [];
  const t = p.tasks;
  const after = (at: string | undefined) => Boolean(at && at >= startedAt);
  const open = anamneseOpen(t);

  if (
    !open &&
    !p.negotiationPending &&
    fichasReleased(t, factsOfPlan(p)) &&
    !p.submitted.cadastro_matricula
  ) {
    const at = t.fichas_liberadas
      ? t.fichas_liberadas.at
      : max(...DOCS.map((d) => t[d.key]?.at));
    if (after(at))
      out.push({
        purpose: "ficha_cadastro",
        key: `${p.id}:prox:ficha_cadastro`,
        dueAt: new Date(new Date(at!).getTime() + HOUR / 2),
      });
  }
  const f1 = p.submitted.cadastro_matricula;
  if (
    !open &&
    !p.negotiationPending &&
    f1 &&
    !p.submitted.ficha_estudante &&
    after(f1)
  )
    out.push({
      purpose: "ficha_estudante",
      key: `${p.id}:prox:ficha_estudante`,
      dueAt: new Date(new Date(f1).getTime() + HOUR / 2),
    });
  if (t.contrato?.s === "feito" && !p.appointmentId && after(t.contrato.at))
    out.push({
      purpose: "anamnese_liberada",
      key: `${p.id}:prox:anamnese_liberada`,
      dueAt: new Date(t.contrato.at!),
    });

  if (p.devolutivaOpen && !p.devolutivaAppointmentId && after(t.sondagem?.at))
    out.push({
      purpose: "devolutiva_liberada",
      key: `${p.id}:prox:devolutiva_liberada`,
      dueAt: new Date(t.sondagem!.at!),
    });

  // Transferência definitiva adiada: duas cobranças antes do prazo (20/01 e
  // 11/02 no prazo padrão de 15/02), às 9h, só se ainda não chegou.
  if (transferPending(p)) {
    const deadline = transferDeadline(
      p.anoLetivo ?? "",
      t.transferencia_prazo?.at,
    );
    for (const day of transferReminders(deadline)) {
      const [y, m, d] = day.split("-").map(Number) as [number, number, number];
      const due = recifeAt(y, m - 1, d, 9);
      if (due.getTime() < now.getTime() - 2 * 24 * HOUR) continue; // passou
      out.push({
        purpose: "transferencia_pendente",
        key: `${p.id}:transf:${day}`,
        dueAt: due,
        payload: {
          prazo: `${deadline.slice(8, 10)}/${deadline.slice(5, 7)}/${deadline.slice(0, 4)}`,
        },
      });
    }
  }

  const step = familyStep(p);
  if (step) {
    const last = max(
      startedAt,
      p.createdAt,
      ...Object.values(t).map((x) =>
        x && typeof x === "object" && "at" in x ? (x.at as string) : "",
      ),
      ...Object.values(p.submitted),
    );
    if (businessDaysBetween(new Date(last), now) >= 2)
      out.push({ purpose: step, key: `${p.id}:parado:${step}`, dueAt: now });
  }
  return out;
}

const fmtDayHour = (d: Date) => {
  const l = local(d);
  const wd = [
    "domingo",
    "segunda",
    "terça",
    "quarta",
    "quinta",
    "sexta",
    "sábado",
  ][l.getUTCDay()];
  const dd = String(l.getUTCDate()).padStart(2, "0");
  const mm = String(l.getUTCMonth() + 1).padStart(2, "0");
  return `${wd}, ${dd}/${mm}, às ${fmtHour(d)}`;
};
const fmtHour = (d: Date) => {
  const l = local(d);
  return `${String(l.getUTCHours()).padStart(2, "0")}:${String(l.getUTCMinutes()).padStart(2, "0")}`;
};

/** Confirmação e lembretes de um agendamento confirmado. */
export function planAppointment(
  processId: string,
  a: AppointmentLite,
  now: Date,
): PlannedMessage[] {
  if (a.status !== "CONFIRMED" || a.startsAt <= now) return [];
  const base = `${processId}:ag:${a.id}:${a.startsAt.toISOString()}`;
  const common = {
    tipo: a.kind,
    psicologa: a.psychologist,
    local: a.location,
    hora: fmtHour(a.startsAt),
    dia_hora: fmtDayHour(a.startsAt),
  };
  const out: PlannedMessage[] = [
    {
      purpose: "agendamento_confirmado",
      key: `${base}:confirmacao`,
      dueAt: now,
      payload: common,
    },
  ];
  const l = local(a.startsAt);
  const [y, m, d] = [l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()];
  const eve = recifeAt(y, m, d - 1, 18);
  const morning = recifeAt(y, m, d, 7);
  const hourBefore = new Date(a.startsAt.getTime() - HOUR);
  // Marcado em cima da hora: só os lembretes que ainda fazem sentido.
  if (eve > now && eve.getTime() - a.createdAt.getTime() > 2 * HOUR)
    out.push({
      purpose: "agendamento_lembrete",
      key: `${base}:vespera`,
      dueAt: eve,
      payload: { ...common, quando: "amanhã" },
    });
  if (morning > now && a.startsAt.getTime() - morning.getTime() >= 2 * HOUR)
    out.push({
      purpose: "agendamento_lembrete",
      key: `${base}:dia`,
      dueAt: morning,
      payload: { ...common, quando: "hoje" },
    });
  if (hourBefore > now)
    out.push({
      purpose: "agendamento_lembrete",
      key: `${base}:1h`,
      dueAt: hourBefore,
      payload: { ...common, quando: "daqui a 1 hora" },
    });
  return out;
}

/**
 * Pode sair agora? Links e confirmação: 7h às 21h, qualquer dia. Lembrete de
 * etapa parada: dias úteis, 8h às 18h. Lembretes do agendamento: na hora marcada.
 */
export function inWindow(purpose: Purpose, key: string, now: Date): boolean {
  const l = local(now);
  const h = l.getUTCHours();
  if (purpose === "agendamento_lembrete") return true;
  if (key.includes(":parado:")) {
    const wd = l.getUTCDay();
    return wd >= 1 && wd <= 5 && h >= 8 && h < 18;
  }
  return h >= 7 && h < 21;
}
