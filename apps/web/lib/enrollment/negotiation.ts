/**
 * Ficha de negociação (migration 0079): campos, termos e o HTML timbrado (o
 * mesmo para a página do aceite e para o PDF). Sem dependências de servidor.
 */
import { allowsSpecial, primeDays } from "./prime.ts";

export interface NegotiationData {
  ano: string;
  guardian_id?: string;
  resp_nome: string;
  resp_cpf: string;
  resp_email: string;
  resp_celular: string;
  aluno: string;
  turma: string;
  filhos: string; // "1" … "5 ou +"
  prime: string; // "" | "Prime" | "Prime 1" … "Prime 5" (com prime_dias, calculado: "Prime N")
  /**
   * Dias de Prime combinados (09/12): os obrigatórios da turma + os extras.
   * null = negociação antiga, sem os dias (vale só o texto de `prime`).
   */
  prime_dias?: string[] | null;
  /** Fundamental: aluno especial, sem Prime (plano "Prime 0 (Alunos Esp)"). */
  aluno_especial?: boolean;
  prime_valor: number | null;
  valor_12x: number | null;
  valor_13x: number | null;
  /** Qual a família escolheu: 12x = plano normal; 13x = plano "c/ Rematr Antec". */
  opcao_parcelas?: "12x" | "13x" | "";
  valor_outro: string; // ex.: "4x de R$ 2.639,00"
  primeira_parcela: string; // "Isenta" ou o % de desconto
  desconto_mensalidade: number | null; // %
  desconto_periodo: string; // ex.: "outubro a dezembro" (vazio = o ano todo)
  forma_pagamento: string;
  valor_pagamento: number | null;
  vencimento: string; // dia do mês
  oficinas: string[];
  autorizado_por: string;
  observacoes: string;
}

export const EMPTY_NEGOTIATION: NegotiationData = {
  ano: "",
  resp_nome: "",
  resp_cpf: "",
  resp_email: "",
  resp_celular: "",
  aluno: "",
  turma: "",
  filhos: "1",
  prime: "",
  prime_dias: null,
  aluno_especial: false,
  prime_valor: null,
  valor_12x: null,
  valor_13x: null,
  opcao_parcelas: "",
  valor_outro: "",
  primeira_parcela: "",
  desconto_mensalidade: null,
  desconto_periodo: "",
  forma_pagamento: "",
  valor_pagamento: null,
  vencimento: "",
  oficinas: ["", "", ""],
  autorizado_por: "",
  observacoes: "",
};

export const PRIMES = [
  "Prime",
  "Prime 1",
  "Prime 2",
  "Prime 3",
  "Prime 4",
  "Prime 5",
];
export const PAGAMENTOS = [
  "Pix",
  "Débito",
  "Transferência",
  "Espécie",
  "Boleto",
];
export const FILHOS = ["1", "2", "3", "4", "5 ou +"];

/**
 * Normaliza Prime e 12x/13x (servidor e tela): dias obrigatórios da turma
 * sempre marcados, "Prime N" pelo número de dias, aluno especial só no
 * Fundamental (sem dias) e a escolha 12x/13x quando só há um dos valores.
 */
export function normalizePrime(d: NegotiationData): NegotiationData {
  const especial = Boolean(d.aluno_especial) && allowsSpecial(d.turma);
  const temDias = Array.isArray(d.prime_dias);
  const dias = temDias || especial ? primeDays(d.turma, d.prime_dias ?? [], especial) : null;
  const opcao =
    d.valor_12x != null && d.valor_13x == null
      ? "12x"
      : d.valor_13x != null && d.valor_12x == null
        ? "13x"
        : d.valor_12x != null && d.valor_13x != null &&
            (d.opcao_parcelas === "12x" || d.opcao_parcelas === "13x")
          ? d.opcao_parcelas
          : "";
  return {
    ...d,
    aluno_especial: especial,
    prime_dias: dias,
    prime: dias ? (dias.length ? `Prime ${dias.length}` : "") : d.prime,
    opcao_parcelas: opcao,
  };
}

/** "Prime 2 (segunda e quinta)", "Sem Prime (aluno especial)"; vazio sem dias. */
export function primeText(d: NegotiationData): string {
  if (d.aluno_especial) return "Sem Prime (aluno especial)";
  const dias = d.prime_dias;
  if (!Array.isArray(dias)) return d.prime;
  if (!dias.length) return "Sem Prime";
  const low = dias.map((x) => x.toLowerCase());
  const lista = low.length > 1 ? `${low.slice(0, -1).join(", ")} e ${low.at(-1)}` : low[0];
  return `Prime ${dias.length} (${lista})`;
}

/** Ano letivo: o corrente (matrícula no meio do ano) ou o seguinte. Padrão: o seguinte a partir de agosto. */
export function schoolYears(now = new Date()): {
  options: string[];
  preferred: string;
} {
  const y = now.getFullYear();
  return {
    options: [String(y), String(y + 1)],
    preferred: String(now.getMonth() >= 7 ? y + 1 : y),
  };
}

const DESCUMPRIMENTO =
  "O descumprimento poderá levar à revisão ou à suspensão do desconto, a critério da Direção.";

/** Termos que a família aceita, um a um (cada um com a sua caixa). */
export function negotiationTerms(
  ano: string,
): { id: string; title: string; text: string }[] {
  return [
    {
      id: "validade",
      title: "Validade anual",
      text: `Estou ciente de que os valores e descontos aqui negociados não são vitalícios e valem para o ano letivo de ${ano}. A negociação é revista anualmente, antes do início de cada ano letivo: por iniciativa da escola, a Direção ou o Departamento Financeiro pode convidar o responsável financeiro, antes do início do próximo ano letivo, para reajustar a negociação. Não havendo esse convite, a negociação continua vigente.`,
    },
    {
      id: "pontualidade",
      title: "Pontualidade",
      text: "Estou ciente de que os descontos estão condicionados ao pagamento das mensalidades até a data de vencimento. A mensalidade paga após o vencimento perde o desconto e é cobrada pelo valor integral, acrescida dos encargos previstos no contrato.",
    },
    {
      id: "comportamento",
      title: "Comportamento",
      text: `Estou ciente de que os descontos estão condicionados ao bom comportamento do(a) estudante e à ausência de ocorrências disciplinares. ${DESCUMPRIMENTO}`,
    },
    {
      id: "desempenho",
      title: "Desempenho escolar",
      text: `Estou ciente de que os descontos estão condicionados também ao bom desempenho escolar do(a) estudante, caracterizado pela aprovação sem necessidade de reensino semestral ou anual. ${DESCUMPRIMENTO}`,
    },
    {
      id: "contrato",
      title: "Contrato com valor integral",
      text: "Estou ciente de que o contrato de prestação de serviços educacionais é emitido com o valor integral da anuidade e que os descontos acima valem por esta ficha de negociação.",
    },
  ];
}

export const brl = (n: number | null | undefined) =>
  typeof n === "number" && Number.isFinite(n)
    ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : "";

/** "3.624,00", "3624", "R$ 1.812,5" → número. Vazio/inválido → null. */
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/[R$\s]/g, "");
  if (!s) return null;
  const n = Number(
    s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s,
  );
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** CPF parcial (padrão LGPD): a ficha circula por link e e-mail. */
function maskCpf(cpf: string): string {
  const d = cpf.replace(/\D/g, "");
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : "";
}

/** Linhas de resumo (Ficha 1, card e e-mail). */
export function negotiationSummary(d: NegotiationData): string[] {
  const lines: string[] = [];
  const planos = [
    d.valor_12x != null ? `12x de ${brl(d.valor_12x)}` : "",
    d.valor_13x != null ? `13x de ${brl(d.valor_13x)}` : "",
    d.valor_outro.trim(),
  ].filter(Boolean);
  if (planos.length) lines.push(`Plano: ${planos.join(" · ")}`);
  if (d.valor_12x != null && d.valor_13x != null && d.opcao_parcelas)
    lines.push(`Escolhido: ${d.opcao_parcelas}`);
  if (d.primeira_parcela.trim())
    lines.push(
      `1ª parcela: ${/^\d+([.,]\d+)?$/.test(d.primeira_parcela.trim()) ? `${d.primeira_parcela.trim()}% de desconto` : d.primeira_parcela.trim()}`,
    );
  if (d.desconto_mensalidade != null)
    lines.push(
      `Desconto na mensalidade: ${d.desconto_mensalidade}%${d.desconto_periodo.trim() ? ` (${d.desconto_periodo.trim()})` : ""}`,
    );
  if (d.forma_pagamento)
    lines.push(
      `Pagamento: ${d.forma_pagamento}${d.valor_pagamento != null ? `, ${brl(d.valor_pagamento)}` : ""}`,
    );
  if (d.vencimento.trim()) lines.push(`Vencimento: dia ${d.vencimento.trim()}`);
  const pt = primeText(d);
  if (pt)
    lines.push(`${pt}${d.prime_valor != null ? `: ${brl(d.prime_valor)}` : ""}`);
  const of = d.oficinas.map((o) => o.trim()).filter(Boolean);
  if (of.length) lines.push(`Oficinas: ${of.join(", ")}`);
  return lines;
}

export const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

export interface Acceptance {
  at: string;
  name: string;
  cpf: string;
  ip: string;
  manual?: boolean;
}

/**
 * Ficha timbrada em HTML. Serve à página do aceite e ao PDF (o Google Drive
 * converte este HTML). Estilos simples e em linha: o conversor do Google
 * ignora boa parte do CSS moderno.
 */
export function negotiationHtml(
  d: NegotiationData,
  opts: {
    logoUrl: string;
    version: number;
    terms: { id: string; title: string; text: string }[];
    acceptance?: Acceptance | null;
  },
): string {
  const row = (label: string, value: string) =>
    value
      ? `<tr><td style="padding:4px 8px;color:#555;width:38%;vertical-align:top">${esc(label)}</td><td style="padding:4px 8px;font-weight:bold">${esc(value)}</td></tr>`
      : "";
  const pct = (v: string) =>
    /^\d+([.,]\d+)?$/.test(v.trim()) ? `${v.trim()}%` : v.trim();
  const of = d.oficinas.map((o) => o.trim()).filter(Boolean);
  const acc = opts.acceptance;
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;font-size:11pt;line-height:1.4">
<p style="text-align:center;margin:0 0 4px"><img src="${esc(opts.logoUrl)}" alt="Eccoprime" width="220" style="width:220px"></p>
<h1 style="text-align:center;color:#0d6b3f;font-size:18pt;margin:6px 0 2px">Ficha de Negociação · Matrícula ${esc(d.ano)}</h1>
<p style="text-align:center;color:#555;margin:0 0 14px;font-size:9pt">Versão ${opts.version}</p>
<table style="width:100%;border-collapse:collapse;margin-bottom:10px">
${row("Responsável financeiro", d.resp_nome)}${row("CPF", maskCpf(d.resp_cpf))}${row("Aluno(a)", d.aluno)}${row("Turma", d.turma)}${row("Número de filhos na escola", d.filhos)}
</table>
<h2 style="color:#0d6b3f;font-size:13pt;margin:12px 0 4px">Negociação</h2>
<table style="width:100%;border-collapse:collapse;margin-bottom:10px">
${row("12x", brl(d.valor_12x))}${row("13x", brl(d.valor_13x))}${row("Escolhido", d.valor_12x != null && d.valor_13x != null ? d.opcao_parcelas ?? "" : "")}${row("Outro plano", d.valor_outro.trim())}
${row("1ª parcela", d.primeira_parcela.trim() ? (/^\d/.test(d.primeira_parcela.trim()) ? `${pct(d.primeira_parcela)} de desconto` : d.primeira_parcela.trim()) : "")}
${row("Desconto na mensalidade", d.desconto_mensalidade != null ? `${d.desconto_mensalidade}%${d.desconto_periodo.trim() ? ` (${d.desconto_periodo.trim()})` : ""}` : "")}
${row("Forma de pagamento", d.forma_pagamento)}${row("Valor", brl(d.valor_pagamento))}${row("Vencimento", d.vencimento.trim() ? `dia ${d.vencimento.trim()}` : "")}
${row("Prime", [primeText(d), brl(d.prime_valor)].filter(Boolean).join(": "))}${row("Oficinas", of.join(", "))}
${row("Autorizado por", d.autorizado_por)}${row("Observações", d.observacoes.trim())}
</table>
<h2 style="color:#0d6b3f;font-size:13pt;margin:12px 0 4px">Termo de ciência</h2>
${opts.terms.map((t, i) => `<p style="margin:0 0 8px"><b>${i + 1}. ${esc(t.title)}.</b> ${esc(t.text)}${acc ? " <b>[ciente]</b>" : ""}</p>`).join("\n")}
${
  acc
    ? `<p style="margin-top:16px;padding:10px;border:1px solid #0d6b3f;background:#eef7f1">${
        acc.manual
          ? `<b>Ficha assinada à mão</b>, anexada pela escola em ${esc(acc.at)}.`
          : `<b>Aceite eletrônico</b> por ${esc(acc.name)} (CPF ${esc(maskCpf(acc.cpf))}) em ${esc(acc.at)}, do endereço de internet ${esc(acc.ip)}. Cada termo acima foi marcado individualmente. Assinatura eletrônica simples (Lei 14.063/2020).`
      }</p>`
    : ""
}
<p style="text-align:center;color:#777;font-size:8pt;margin-top:18px">Eccoprime International Christian School</p>
</div>`;
}
