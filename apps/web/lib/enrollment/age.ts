/**
 * Alerta de idade × turma (Res. CNE/CEB nº 2/2018: corte em 31/03).
 * Junior N corresponde ao Nº ano do Fundamental e pede N + 5 anos completos
 * até 31/03 do ano letivo. Só avisa; nunca trava. Educação Infantil fica de
 * fora até a escola definir a idade de cada turma.
 */
export function ageVsTurma(
  nascimento: unknown,
  turma: unknown,
  anoLetivo: unknown,
): string | null {
  const m = /^Junior\s*(\d+)/i.exec(typeof turma === "string" ? turma : "");
  const ano = Number(String(anoLetivo ?? "").trim());
  const birth = parseDate(nascimento);
  if (!m || !birth || !Number.isInteger(ano) || ano < 2000) return null;
  const n = Number(m[1]);
  const expected = n + 5;
  // Idade completa em 31/03 do ano letivo.
  let age = ano - birth.y;
  if (birth.m > 3 || (birth.m === 3 && birth.d > 31)) age -= 1;
  if (age === expected) return null;
  return `Idade não confere com a turma: ${age} anos em 31/03/${ano} (Junior ${n} pede ${expected})`;
}

function parseDate(v: unknown): { y: number; m: number; d: number } | null {
  const s = typeof v === "string" ? v.trim() : "";
  let r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (r) return { y: +r[1]!, m: +r[2]!, d: +r[3]! };
  r = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (r) return { y: +r[3]!, m: +r[2]!, d: +r[1]! };
  return null;
}
