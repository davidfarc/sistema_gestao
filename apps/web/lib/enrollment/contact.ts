/**
 * Celular e e-mail da família para agendamento e WhatsApp.
 *
 * Ordem: o contato principal da família (Ficha 1, "Endereço e contato"), o
 * responsável financeiro, a mãe, o pai e o responsável legal. Famílias
 * importadas ou com a Ficha 1 incompleta podem ter só os dados da mãe/pai.
 */
const PREFIXES = ["fam", "fin", "mae", "pai", "resp"] as const;
const str = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

type Data = Record<string, unknown> | null | undefined;

/** Todos os celulares preenchidos, na ordem de preferência (sem repetir). */
export function familyPhones(fam: Data): string[] {
  const out: string[] = [];
  for (const p of PREFIXES) {
    const v = str(fam?.[`${p}_celular`]);
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Todos os e-mails preenchidos, na ordem de preferência (sem repetir). */
export function familyEmails(fam: Data): string[] {
  const out: string[] = [];
  for (const p of PREFIXES) {
    const v = str(fam?.[`${p}_email`]);
    if (v && !out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

export const familyPhone = (fam: Data): string => familyPhones(fam)[0] ?? "";
export const familyEmail = (fam: Data): string => familyEmails(fam)[0] ?? "";
