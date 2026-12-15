/**
 * Faltas pela catraca (ActiveSoft → presenca_aluno). Funções puras.
 *
 * Dia letivo de uma turma = dia útil, antes de hoje, em que pelo menos 30% dos
 * alunos da turma (e no mínimo 2) passaram na catraca. Assim feriado, recesso,
 * férias e turmas que não usam catraca nunca viram falta.
 * Falta = dia letivo da turma sem nenhuma marcação do aluno.
 */
import type { BuscaAtivaAlert } from "./types.ts";

export const KEEP_DAYS = 60;
const SHARE = 0.3;
const MIN_PRESENT = 2;

/** "2026-11-30T00:00:00" → "2026-11-30". */
export function marksToDays(rows: unknown[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const d = (r as { data_marcacao?: unknown })?.data_marcacao;
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d)) out.add(d.slice(0, 10));
  }
  return [...out].sort();
}

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Junta os dias já guardados com os novos, só os últimos KEEP_DAYS. */
export function mergeDays(old: string[], fresh: string[], today: string): string[] {
  const from = addDays(today, -KEEP_DAYS);
  return [...new Set([...old, ...fresh])].filter((d) => d >= from && d <= today).sort();
}

const isWeekday = (ymd: string) => {
  const w = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return w >= 1 && w <= 5;
};

export interface PresenceStudent {
  id: string;
  name: string;
  roomKey: string;
}

/** Alertas de faltas seguidas (3 = atenção, 5 = alerta, 7 = crítico). */
export function absenceAlerts(
  students: PresenceStudent[],
  presence: Map<string, string[]>,
  today: string,
): BuscaAtivaAlert[] {
  const byRoom = new Map<string, PresenceStudent[]>();
  for (const s of students) {
    if (!presence.has(s.id)) continue; // ainda não consultado
    const list = byRoom.get(s.roomKey) ?? [];
    list.push(s);
    byRoom.set(s.roomKey, list);
  }
  const alerts: BuscaAtivaAlert[] = [];
  for (const group of byRoom.values()) {
    const counts = new Map<string, number>();
    for (const s of group) for (const d of presence.get(s.id) ?? []) counts.set(d, (counts.get(d) ?? 0) + 1);
    const need = Math.max(MIN_PRESENT, Math.ceil(group.length * SHARE));
    const schoolDays = [...counts]
      .filter(([d, n]) => n >= need && d < today && isWeekday(d))
      .map(([d]) => d)
      .sort()
      .reverse();
    for (const s of group) {
      const mine = new Set(presence.get(s.id));
      let days = 0;
      for (const d of schoolDays) {
        if (mine.has(d)) break;
        days++;
      }
      if (days < 3) continue;
      alerts.push({
        id: s.id,
        name: s.name,
        days,
        level: days >= 7 ? "red" : days >= 5 ? "orange" : "green",
        lastDate: schoolDays[0],
      });
    }
  }
  return alerts.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, "pt-BR"));
}
