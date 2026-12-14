/**
 * Busca ativa da psicologia: regras puras (sem banco), para a tela e os testes.
 *
 * Protocolo: 5 contatos em que se conseguiu falar com o aluno ou a família,
 * idealmente em 5 dias úteis seguidos. Tentativa sem sucesso (ligação não
 * atendida) fica registrada, mas não conta.
 */

export const GOAL = 5;

export const CHANNELS = [
  { key: "ligacao", label: "Ligação" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "agenda_edu", label: "Agenda Edu" },
  { key: "presencial", label: "Presencial" },
  { key: "outro", label: "Outro" },
] as const;
export type Channel = (typeof CHANNELS)[number]["key"];

export interface Contact {
  /** "YYYY-MM-DD" */
  date: string;
  reached: boolean;
}

const isWeekday = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d !== 0 && d !== 6;
};
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Dias úteis (seg–sex) de `from` a `to`, contando os dois. 0 se `to` < `from`. */
export function weekdaysInclusive(from: string, to: string): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWeekday(d)) n++;
  return n;
}

export interface Progress {
  /** Contatos que contam (conseguiu falar). */
  done: number;
  /** Tentativas sem sucesso. */
  failed: number;
  /** Dia útil do protocolo hoje (1 = dia em que começou). */
  day: number;
  /**
   * Dias úteis já passados (antes de hoje) desde o último contato que conta —
   * ou desde o início — sem nenhum contato que conte.
   */
  behind: number;
  complete: boolean;
}

/** Situação da busca em `today` ("YYYY-MM-DD", no fuso da escola). */
export function progressOf(startDate: string, contacts: Contact[], today: string): Progress {
  const ok = contacts.filter((c) => c.reached);
  const done = ok.length;
  const last = ok.reduce((m, c) => (c.date > m ? c.date : m), "");
  // Base: o último contato que conta; sem nenhum, o dia anterior ao início
  // (o próprio dia do início já é um dia em que se espera contato).
  const base = last || addDays(startDate, -1);
  const yesterday = addDays(today, -1);
  const behind = done >= GOAL ? 0 : weekdaysInclusive(addDays(base, 1), yesterday);
  return {
    done,
    failed: contacts.length - done,
    day: Math.max(1, weekdaysInclusive(startDate, today)),
    behind,
    complete: done >= GOAL,
  };
}
