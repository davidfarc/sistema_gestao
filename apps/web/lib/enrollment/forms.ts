import { applyPrimeRule, FORM1, segmentOf } from "./form1";
import { FORM2 } from "./form2";
import type { Answers, FormDef } from "./schema";

/** Fichas disponíveis: 1 (Ficha do Estudante) e 2 (Ficha de Saúde e Rotina). */
export const FORMS: Record<string, FormDef> = {
  [FORM1.id]: FORM1,
  [FORM2.id]: FORM2,
};

/** Endereço público de cada ficha, depois de /matricula/<token>. */
export const FORM_PATH: Record<string, string> = {
  [FORM1.id]: "",
  [FORM2.id]: "/estudante",
};

/** O que a Ficha 2 traz pronto da Ficha 1 (a família só confere). */
const PREFILL_FROM_FORM1 = ["aluno_nome", "aluno_nascimento", "turma", "prime"];

/** Resposta padrão da cor/raça (Censo Escolar). */
export const COR_RACA_PADRAO = "Não declarada";

/** Respostas de uma criança numa ficha: família + (pré-preenchido) + o que já respondeu nela. */
export function formAnswers(
  formId: string,
  family: Answers,
  childData: Record<string, Answers>,
): Answers {
  const base: Answers = {};
  // Cor/raça começa marcada como "Não declarada"; a família muda se quiser.
  if (formId === FORM1.id) base.aluno_cor_raca = COR_RACA_PADRAO;
  else {
    const f1 = childData[FORM1.id] ?? {};
    for (const k of PREFILL_FROM_FORM1)
      if (f1[k] !== undefined) base[k] = f1[k];
  }
  return derive({ ...family, ...base, ...(childData[formId] ?? {}) });
}

/** Campos de nível família e de nível criança de uma ficha (para aceitar só o que existe). */
export function fieldIds(
  form: FormDef,
  level: "familia" | "crianca",
): Set<string> {
  const ids = new Set<string>();
  for (const s of form.sections)
    if (s.level === level)
      for (const f of s.fields)
        if (f.type !== "info" && !f.derived) ids.add(f.id);
  return ids;
}

/** Campos calculados pelo sistema a partir das respostas. */
export function derive(answers: Answers): Answers {
  const turma = typeof answers.turma === "string" ? answers.turma : "";
  // Prime obrigatório pela turma: "Sim" e os dias da turma marcados.
  return applyPrimeRule({ ...answers, segmento: segmentOf(turma) });
}

/** Valor aceito de uma resposta: texto, lista de textos ou marcação. */
export function sanitize(v: unknown): string | string[] | boolean | undefined {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v.slice(0, 4000);
  if (Array.isArray(v))
    return v
      .filter((x): x is string => typeof x === "string")
      .slice(0, 20)
      .map((x) => x.slice(0, 200));
  return undefined;
}
