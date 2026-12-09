/**
 * Prime (turno da tarde): regra comum à negociação, à Ficha 1, ao card e ao
 * pacote do ActiveSoft. Sem dependências.
 *
 * Obrigatório no Fundamental e no Médio (regra da escola, 07/12): Junior 1 a 4,
 * terça; Junior 5 a 8, quinta; Junior 9 a 12, segunda e quarta. Os dias extras
 * são combinados na negociação. Educação Infantil: sem dia obrigatório.
 * Prime N = número de tardes por semana (o plano do ActiveSoft depende dele).
 */

export const PRIME_DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"] as const;

const turmaStr = (turma: unknown) => (typeof turma === "string" ? turma.trim() : "");

export function primeFixedDays(turma: unknown): string[] {
  const m = /^Junior\s*(\d+)/i.exec(turmaStr(turma));
  if (!m) return [];
  const n = Number(m[1]);
  return n <= 4 ? ["Terça"] : n <= 8 ? ["Quinta"] : ["Segunda", "Quarta"];
}

/** Segmento do plano do ActiveSoft pela turma do sistema. */
export function planSegment(turma: unknown): "infantil" | "fundamental" | "medio" | "" {
  const t = turmaStr(turma);
  if (!t) return "";
  const m = /^Junior\s*(\d+)/i.exec(t);
  if (!m) return /^(Little Kids|Kids)/i.test(t) ? "infantil" : "";
  return Number(m[1]) <= 9 ? "fundamental" : "medio";
}

/** Só no Fundamental existe o plano "Prime 0 (Alunos Esp)". */
export function allowsSpecial(turma: unknown): boolean {
  return planSegment(turma) === "fundamental";
}

/**
 * Dias de Prime que valem: os obrigatórios da turma + os extras marcados, na
 * ordem da semana. Aluno especial (só Fundamental): nenhum dia.
 */
export function primeDays(turma: unknown, marked: unknown, especial = false): string[] {
  if (especial && allowsSpecial(turma)) return [];
  const fixed = primeFixedDays(turma);
  const list = Array.isArray(marked) ? marked : [];
  return PRIME_DAYS.filter((d) => fixed.includes(d) || list.includes(d));
}

/** "Prime 2" a partir dos dias marcados (nenhum dia = "Prime 0"). */
export function primeLabel(days: string[]): string {
  return `Prime ${days.length}`;
}
