/**
 * Motor das fichas de matrícula: cada ficha é DADO (seções, perguntas,
 * condições, português e inglês); a mesma tela exibe, salva e valida.
 * Mudar uma pergunta é mudar uma linha da definição.
 *
 * Nível: "familia" = preenchido uma vez e valendo para todos os filhos
 * (endereço, mãe, pai, responsável financeiro, guarda); "crianca" = por filho.
 */

export type Lang = "pt" | "en";
export type Text = { pt: string; en: string };

export type FieldType =
  | "text"
  | "long"
  | "date"
  | "email"
  | "phone"
  | "cpf"
  | "cep"
  | "select"
  | "radio"
  | "checks"
  | "consent"
  | "file"
  | "info";

export interface Condition {
  field: string;
  /** Mostra quando o valor é um destes (em "checks", quando contém um deles). */
  in: string[];
}

export interface Field {
  id: string;
  type: FieldType;
  label: Text;
  help?: Text;
  /** Link mostrado depois da ajuda (ex.: Política de Privacidade). */
  link?: { href: string; text: Text };
  required?: boolean;
  options?: { value: string; label: Text }[];
  showIf?: Condition;
  /** Calculado pelo sistema (não é perguntado; só exibido). */
  derived?: boolean;
  /** Texto longo com a caixinha "Não se aplica" (grava NA_VALUE). */
  allowNA?: boolean;
  /**
   * Opções obrigatórias pelas outras respostas: ficam marcadas e travadas
   * (ex.: os dias de Prime da turma). Quem garante o valor gravado é o
   * `derive` das fichas; aqui é só a tela.
   */
  fixed?: (answers: Answers) => string[];
  /**
   * Todas as opções travadas (ex.: dias de Prime da negociação aceita), com o
   * aviso devolvido. null = segue o `fixed`.
   */
  locked?: (answers: Answers) => Text | null;
}

/** Valor gravado quando a família marca "Não se aplica" num campo com allowNA. */
export const NA_VALUE = "Não se aplica";

export interface Section {
  id: string;
  level: "familia" | "crianca";
  title: Text;
  intro?: Text;
  fields: Field[];
}

export interface FormDef {
  id: string;
  version: string;
  title: Text;
  opening: Text;
  closing: Text;
  sections: Section[];
}

export type Answers = Record<string, string | string[] | boolean | undefined>;

export const t = (pt: string, en: string): Text => ({ pt, en });
export const opt = (value: string, en?: string) => ({
  value,
  label: t(value, en ?? value),
});

export function visible(field: Field, answers: Answers): boolean {
  if (!field.showIf) return true;
  const v = answers[field.showIf.field];
  if (Array.isArray(v)) return v.some((x) => field.showIf!.in.includes(x));
  return typeof v === "string" && field.showIf.in.includes(v);
}

const filled = (v: Answers[string]) =>
  Array.isArray(v)
    ? v.length > 0
    : typeof v === "boolean"
      ? v
      : typeof v === "string"
        ? v.trim() !== ""
        : false;

/** CPF com dígitos verificadores (11 dígitos). */
export function validCpf(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (len: number) => {
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(d[i]) * (len + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** Problemas de uma seção (campos visíveis e obrigatórios vazios, formatos inválidos). */
export function sectionErrors(
  section: Section,
  answers: Answers,
  lang: Lang,
): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  for (const f of section.fields) {
    if (f.type === "info" || f.derived || !visible(f, answers)) continue;
    const v = answers[f.id];
    if (f.required && !filled(v)) {
      out.push({
        field: f.id,
        message: lang === "pt" ? "Obrigatório" : "Required",
      });
      continue;
    }
    if (typeof v !== "string" || !v.trim()) continue;
    if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) {
      out.push({
        field: f.id,
        message: lang === "pt" ? "E-mail inválido" : "Invalid e-mail",
      });
    }
    if (f.type === "phone" && v.replace(/\D/g, "").length < 10) {
      out.push({
        field: f.id,
        message: lang === "pt" ? "Telefone com DDD" : "Phone with area code",
      });
    }
    if (f.type === "cep" && v.replace(/\D/g, "").length !== 8) {
      out.push({
        field: f.id,
        message: lang === "pt" ? "CEP com 8 dígitos" : "8-digit zip code",
      });
    }
    // CPF brasileiro conferido; passaporte (com letras) passa.
    if (f.type === "cpf" && /^[\d.\-\s]+$/.test(v) && !validCpf(v)) {
      out.push({
        field: f.id,
        message: lang === "pt" ? "CPF inválido" : "Invalid CPF",
      });
    }
  }
  return out;
}

/** Só as respostas das perguntas visíveis (o que ficou escondido por condição não vai). */
export function cleanAnswers(sections: Section[], answers: Answers): Answers {
  const out: Answers = {};
  for (const s of sections)
    for (const f of s.fields)
      if (
        f.type !== "info" &&
        visible(f, answers) &&
        answers[f.id] !== undefined
      )
        out[f.id] = answers[f.id];
  return out;
}
