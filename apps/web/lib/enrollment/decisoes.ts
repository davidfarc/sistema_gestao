/**
 * Decisões para o ActiveSoft (OpenSpec `decisoes-no-inicio-matricula`): turma
 * com A/B, plano exato e contrato, sugeridos pelo sistema e confirmados pela
 * secretaria na etapa Contrato. Funções puras, sem servidor.
 */
import { modeloContrato } from "./activesoft.ts";
import { normalizePrime, primeText, type NegotiationData } from "./negotiation.ts";
import { resolverPlano, type Plano } from "./planos.ts";
import { planSegment } from "./prime.ts";

/** O que a secretaria confirma (gravado em enrollment_process.decisoes). */
export interface Decisoes {
  turma: string;
  /** Turma que o sistema sugeriu na hora (a secretaria pode ter corrigido). */
  turmaSugerida: string;
  plano: string;
  /** Acima de 30% de desconto: só o contrato de descontos especiais. */
  contratoEspecial: boolean;
  contrato: string;
  /** Base da sugestão, para avisar quando algo mudar depois. */
  primeN: number | null;
  opcao: "12x" | "13x" | "";
  especial: boolean;
  negociacaoVersao: number | null;
}

export interface Sugestao extends Decisoes {
  /** "Prime 2 (segunda e quarta)". */
  primeTexto: string;
  /** Por que o plano não foi sugerido ("" quando foi). */
  planoMotivo: string;
  /** De onde veio a turma. */
  turmaOrigem: "ficha1" | "negociacao" | "card" | "";
}

export interface EntradaSugestao {
  turmaFicha1: string;
  turmaCard: string;
  negociacao: NegotiationData | null;
  negociacaoVersao: number | null;
  catalogo: Plano[];
  ano: string;
}

export function sugerir(e: EntradaSugestao): Sugestao {
  const n = e.negociacao ? normalizePrime(e.negociacao) : null;
  const turma = e.turmaFicha1 || n?.turma || e.turmaCard;
  const turmaOrigem = e.turmaFicha1 ? "ficha1" : n?.turma ? "negociacao" : e.turmaCard ? "card" : "";
  const especial = Boolean(n?.aluno_especial);
  const primeN = n && Array.isArray(n.prime_dias) ? n.prime_dias.length : null;
  const opcao = n?.opcao_parcelas ?? "";
  const r = n
    ? resolverPlano(e.catalogo, { segmento: planSegment(turma), primeN, opcao, especial }, e.ano)
    : { motivo: "sem negociação aceita" };
  const pct = n?.desconto_mensalidade ?? null;
  return {
    turma,
    turmaSugerida: turma,
    plano: "nome" in r ? r.nome : "",
    planoMotivo: "motivo" in r ? r.motivo : "",
    contratoEspecial: (pct ?? 0) > 30,
    contrato: modeloContrato(pct),
    primeN,
    opcao,
    especial,
    negociacaoVersao: e.negociacaoVersao,
    primeTexto: n ? primeText(n) : "",
    turmaOrigem,
  };
}

/** O que mudou desde a confirmação (vazio = segue valendo). */
export function diferencas(conf: Decisoes, atual: Sugestao): string[] {
  const out: string[] = [];
  if (conf.turmaSugerida !== atual.turma)
    out.push(`Turma mudou de ${conf.turmaSugerida || "—"} para ${atual.turma || "—"}`);
  if (conf.primeN !== atual.primeN)
    out.push(`Prime mudou de ${conf.primeN ?? "—"} para ${atual.primeN ?? "—"}`);
  if (conf.opcao !== atual.opcao)
    out.push(`Plano da negociação mudou de ${conf.opcao || "—"} para ${atual.opcao || "—"}`);
  if (conf.especial !== atual.especial) out.push("Aluno especial mudou na negociação");
  if (conf.contratoEspecial !== atual.contratoEspecial)
    out.push(`Contrato mudou: agora ${atual.contrato}`);
  if (conf.negociacaoVersao !== atual.negociacaoVersao && !out.length)
    out.push(`Nova versão da negociação (${atual.negociacaoVersao ?? "—"})`);
  return out;
}
