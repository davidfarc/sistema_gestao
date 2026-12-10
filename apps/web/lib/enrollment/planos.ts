/**
 * Catálogo dos planos de pagamento do ActiveSoft (OpenSpec
 * `decisoes-no-inicio-matricula`). Funções puras, sem servidor.
 *
 * O arquivo `.planopagamento` é a exportação do próprio ActiveSoft (Financeiro
 * → Configurações → Contas a receber → Planos de pagamento): texto ISO-8859-1
 * em formato INI, com seções `[TbPlanoPagamento_<nome>]`,
 * `[TbPlanoPagamentoParcela_<id>]` e `[TbPlanoPagamentoParcelaLancamento_<id>]`.
 *
 * Regra do plano anual (arquivo de 2027 e explicação do David, 09/12):
 * segmento (Infantil, Fundamental I e II, Médio) + Prime N (tardes por semana)
 * + 12x (plano normal) ou 13x (plano "c/ Rematr Antec": 12 mensalidades menores
 * e as parcelas do plano "Rematr." cobradas à parte) + aluno especial ("Prime 0
 * (Alunos Esp)", só no Fundamental).
 */

export type Tipo = "anual" | "rematricula" | "oficina" | "outro";
export type Segmento = "infantil" | "fundamental" | "medio" | "";

export interface Classificacao {
  tipo: Tipo;
  segmento: Segmento;
  prime: number | null;
  antecipada: boolean;
  especial: boolean;
}

export interface Plano extends Classificacao {
  nome: string;
  ativo: boolean;
  parcelas: number;
  total: number;
  valor_parcela: number;
}

export interface Importacao {
  planos: Plano[];
  /** Ano mais citado nos nomes dos planos anuais ("2027"). */
  ano: string;
  resumo: {
    total: number;
    anual: number;
    rematricula: number;
    oficina: number;
    outro: number;
    /** Avisos para a gestão corrigir no ActiveSoft. */
    avisos: string[];
  };
}

const norm = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Classifica um plano pelo nome, tolerando as variações do ActiveSoft. */
export function classificar(nome: string): Classificacao {
  const n = norm(nome);
  const segmento: Segmento = /infantil/.test(n)
    ? "infantil"
    : /fund/.test(n)
      ? "fundamental"
      : /medio/.test(n)
        ? "medio"
        : "";
  const pm = /\b(?:prime|pr)\s*(\d)\b/.exec(n);
  const prime = pm ? Number(pm[1]) : null;
  const especial = /alunos? esp/.test(n);
  let tipo: Tipo = "outro";
  if (/^oficina\b/.test(n)) tipo = "oficina";
  else if (/^rematr\b/.test(n) && segmento && prime !== null) tipo = "rematricula";
  else if (segmento && prime !== null) tipo = "anual";
  const antecipada = tipo === "anual" && /rematr\w*\.?\s*antec/.test(n);
  return {
    tipo,
    segmento: tipo === "anual" || tipo === "rematricula" ? segmento : "",
    prime: tipo === "anual" || tipo === "rematricula" ? prime : null,
    antecipada,
    especial,
  };
}

/** Seções do INI: nome → chave → valor. */
function secoes(texto: string): { nome: string; kv: Record<string, string> }[] {
  const out: { nome: string; kv: Record<string, string> }[] = [];
  let cur: { nome: string; kv: Record<string, string> } | null = null;
  for (const raw of texto.split(/\r?\n/)) {
    const line = raw.replace(/^﻿/, "");
    const h = /^\[(.+)\]\s*$/.exec(line);
    if (h) {
      cur = { nome: h[1]!, kv: {} };
      out.push(cur);
      continue;
    }
    const i = line.indexOf("=");
    if (cur && i > 0) cur.kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

const num = (v: string | undefined) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Lê o `.planopagamento` (já decodificado de ISO-8859-1). Devolve null quando
 * o arquivo não tem planos (outro sistema ou arquivo errado).
 */
export function parsePlanoPagamento(texto: string): Importacao | null {
  const secs = secoes(texto);
  const planosRaw = secs.filter((s) => /^TbPlanoPagamento_/.test(s.nome));
  if (!planosRaw.length) return null;
  const parcelaDoPlano = new Map<string, string>(); // IdPlanoPagamentoParcela → IdPlanoPagamento
  const vencimento = new Map<string, string>(); // IdPlanoPagamentoParcela → DataVencimento
  for (const s of secs)
    if (/^TbPlanoPagamentoParcela_/.test(s.nome)) {
      parcelaDoPlano.set(s.kv.IdPlanoPagamentoParcela ?? "", s.kv.IdPlanoPagamento ?? "");
      vencimento.set(s.kv.IdPlanoPagamentoParcela ?? "", s.kv.DataVencimento ?? "");
    }
  const lanc = new Map<string, { valor: number; venc: string }[]>();
  for (const s of secs)
    if (/^TbPlanoPagamentoParcelaLancamento_/.test(s.nome)) {
      const parcela = s.kv.IdPlanoPagamentoParcela ?? "";
      const plano = parcelaDoPlano.get(parcela);
      if (!plano) continue;
      const l = lanc.get(plano) ?? [];
      l.push({ valor: num(s.kv.ValorServico), venc: vencimento.get(parcela) ?? "" });
      lanc.set(plano, l);
    }

  const planos: Plano[] = [];
  const seen = new Set<string>();
  const anos = new Map<string, number>();
  for (const s of planosRaw) {
    const nome = (s.kv.NomePlanoPagamento || s.nome.replace(/^TbPlanoPagamento_/, "")).trim();
    if (!nome || seen.has(nome)) continue;
    seen.add(nome);
    const l = lanc.get(s.kv.IdPlanoPagamento ?? "") ?? [];
    const c = classificar(nome);
    planos.push({
      nome,
      ativo: s.kv.StAtivo !== "0",
      parcelas: l.length,
      total: r2(l.reduce((a, x) => a + x.valor, 0)),
      valor_parcela: r2(l[0]?.valor ?? 0),
      ...c,
    });
    if (c.tipo === "anual") {
      const y = /\b(20\d\d)\b/.exec(nome)?.[1];
      if (y) anos.set(y, (anos.get(y) ?? 0) + 1);
    }
  }
  const ano = [...anos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";

  const avisos: string[] = [];
  for (const p of planos) {
    if (p.tipo !== "anual") continue;
    if (ano && !p.nome.includes(ano))
      avisos.push(`"${p.nome}": o nome não traz o ano ${ano}.`);
    const l = lanc.get(planosRaw.find((s) => (s.kv.NomePlanoPagamento ?? "").trim() === p.nome)?.kv.IdPlanoPagamento ?? "") ?? [];
    const fora = l.filter((x) => ano && !x.venc.endsWith(`/${ano}`)).length;
    if (fora) avisos.push(`"${p.nome}": ${fora} parcela(s) com vencimento fora de ${ano}.`);
    if (p.parcelas !== 12) avisos.push(`"${p.nome}": ${p.parcelas} parcela(s), esperado 12.`);
  }
  const conta = (t: Tipo) => planos.filter((p) => p.tipo === t).length;
  return {
    planos,
    ano,
    resumo: {
      total: planos.length,
      anual: conta("anual"),
      rematricula: conta("rematricula"),
      oficina: conta("oficina"),
      outro: conta("outro"),
      avisos,
    },
  };
}

export interface Pedido {
  segmento: Segmento;
  /** Número de tardes de Prime por semana. */
  primeN: number | null;
  /** Escolha da família na negociação. */
  opcao: "12x" | "13x" | "";
  especial: boolean;
}

const SEG_NOME: Record<string, string> = {
  infantil: "Infantil",
  fundamental: "Fundamental",
  medio: "Médio",
};

/**
 * O plano anual da matrícula: exatamente um plano ativo do catálogo do ano.
 * Senão, o motivo (para o card mostrar).
 */
export function resolverPlano(
  catalogo: Pick<Plano, "nome" | "ativo" | "tipo" | "segmento" | "prime" | "antecipada" | "especial">[],
  p: Pedido,
  ano: string,
): { nome: string } | { motivo: string } {
  if (!catalogo.length)
    return { motivo: `importe os planos de ${ano || "do ano"} em Configurações → Integrações` };
  if (!p.segmento) return { motivo: "turma sem segmento conhecido" };
  if (p.primeN === null) return { motivo: "faltam os dias de Prime na negociação" };
  if (!p.opcao) return { motivo: "falta escolher 12x ou 13x na negociação" };
  const doSeg = catalogo.filter((c) => c.ativo && c.tipo === "anual" && c.segmento === p.segmento);
  const achados = doSeg.filter(
    (c) => c.prime === p.primeN && c.antecipada === (p.opcao === "13x") && c.especial === p.especial,
  );
  if (achados.length === 1) return { nome: achados[0]!.nome };
  if (achados.length > 1)
    return { motivo: `mais de um plano possível: ${achados.map((a) => a.nome).join("; ")}` };
  const primes = [...new Set(doSeg.filter((c) => c.especial === p.especial).map((c) => c.prime))]
    .filter((x): x is number => x !== null)
    .sort();
  const seg = SEG_NOME[p.segmento] ?? p.segmento;
  if (!primes.includes(p.primeN))
    return {
      motivo: primes.length
        ? `no ${seg} só existe ${primes.map((x) => `Prime ${x}`).join(", ")} em ${ano}`
        : `nenhum plano do ${seg} em ${ano}`,
    };
  return {
    motivo: `nenhum plano ${p.opcao}${p.especial ? " de aluno especial" : ""} do ${seg} com Prime ${p.primeN} em ${ano}`,
  };
}
