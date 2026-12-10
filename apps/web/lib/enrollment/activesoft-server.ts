import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { toActiveSoft, type AsPacote } from "./activesoft";
import { diferencas, sugerir, type Decisoes, type Sugestao } from "./decisoes";
import { EMPTY_NEGOTIATION, normalizePrime, primeText, type NegotiationData } from "./negotiation";
import type { Plano } from "./planos";
import { factsOf, type TaskMap } from "./process";
import type { Answers } from "./schema";

/**
 * Leitura do banco para o lançamento no ActiveSoft. Só lê; quem chama já
 * conferiu o login da equipe (rotas em /api/matricula/activesoft).
 */

interface Row {
  id: string;
  stage: string;
  turma: string | null;
  tasks: TaskMap | null;
  decisoes: Decisoes | null;
  decisoes_por: string | null;
  decisoes_em: string | null;
  enrollment_family: { label: string; data: Answers } | null;
  enrollment_child: {
    data: Record<string, Answers> | null;
    submitted: Record<string, string> | null;
  } | null;
}

const SELECT =
  "id, stage, turma, tasks, decisoes, decisoes_por, decisoes_em, enrollment_family(label, data), enrollment_child(data, submitted)";
// Sem a migration 0091 (colunas de decisões), lê como antes.
const SELECT_OLD =
  "id, stage, turma, tasks, enrollment_family(label, data), enrollment_child(data, submitted)";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Negociação que vale: a aceita mais nova; senão, a mais nova não cancelada. */
async function negotiationOf(
  processId: string,
): Promise<{ data: NegotiationData; version: number; aceita: boolean } | null> {
  const { data } = await createAdminClient()
    .from("enrollment_negotiation" as never)
    .select("status, data, version")
    .eq("process_id", processId)
    .order("version", { ascending: false });
  const rows = (data ?? []) as unknown as {
    status: string;
    data: Partial<NegotiationData>;
    version: number;
  }[];
  const n =
    rows.find((r) => r.status === "aceita") ??
    rows.find((r) => r.status !== "cancelada");
  return n
    ? { data: { ...EMPTY_NEGOTIATION, ...n.data }, version: n.version, aceita: n.status === "aceita" }
    : null;
}

async function processRow(processId: string, org: string): Promise<Row | null> {
  const db = createAdminClient();
  const q = (cols: string) =>
    db.from("enrollment_process" as never).select(cols).eq("id", processId).eq("organization_id", org).maybeSingle();
  let { data, error } = await q(SELECT);
  if (error && /decisoes/.test(error.message)) ({ data, error } = await q(SELECT_OLD));
  return (data as unknown as Row | null) ?? null;
}

/** Catálogo e 1º dia letivo do ano (vazios sem a migration 0091 ou sem importação). */
async function yearOf(org: string, ano: string): Promise<{ catalogo: Plano[]; primeiroDia: string }> {
  if (!/^\d{4}$/.test(ano)) return { catalogo: [], primeiroDia: "" };
  const db = createAdminClient();
  const [{ data: plans }, { data: year }] = await Promise.all([
    db.from("activesoft_payment_plan" as never).select("nome, ativo, parcelas, total, valor_parcela, tipo, segmento, prime, antecipada, especial").eq("organization_id", org).eq("ano", ano),
    db.from("activesoft_year" as never).select("primeiro_dia").eq("organization_id", org).eq("ano", ano).maybeSingle(),
  ]);
  return {
    catalogo: ((plans ?? []) as unknown as Plano[]).map((p) => ({ ...p, total: Number(p.total), valor_parcela: Number(p.valor_parcela) })),
    primeiroDia: (year as unknown as { primeiro_dia: string | null } | null)?.primeiro_dia ?? "",
  };
}

export interface DecisionState {
  sugestao: Sugestao;
  confirmadas: Decisoes | null;
  por: string;
  em: string;
  diferencas: string[];
  /** "Contrato emitido" marcado: decisões só leitura. */
  travado: boolean;
  negociacaoAceita: boolean;
  /** Planos anuais ativos do ano, para a secretaria corrigir. */
  planos: string[];
  ano: string;
  primeiroDia: string;
}

function decisionStateOf(
  r: Row,
  neg: Awaited<ReturnType<typeof negotiationOf>>,
  year: { catalogo: Plano[]; primeiroDia: string },
  ano: string,
): DecisionState {
  const f1 = r.enrollment_child?.data?.cadastro_matricula ?? {};
  const sugestao = sugerir({
    turmaFicha1: str(f1.turma),
    turmaCard: r.turma ?? "",
    negociacao: neg?.aceita ? neg.data : null,
    negociacaoVersao: neg?.aceita ? neg.version : null,
    catalogo: year.catalogo,
    ano,
  });
  const confirmadas = r.decisoes ?? null;
  return {
    sugestao,
    confirmadas,
    por: r.decisoes_por ?? "",
    em: r.decisoes_em ?? "",
    diferencas: confirmadas ? diferencas(confirmadas, sugestao) : [],
    travado: r.tasks?.contrato?.s === "feito",
    negociacaoAceita: Boolean(neg?.aceita),
    planos: year.catalogo
      .filter((p) => p.ativo && p.tipo === "anual")
      .map((p) => p.nome)
      .sort((a, b) => a.localeCompare(b, "pt-BR")),
    ano,
    primeiroDia: year.primeiroDia,
  };
}

const anoOf = (f1: Answers, neg: { data: NegotiationData } | null) =>
  str(f1.ano_letivo) || str(neg?.data.ano);

/** Estado das decisões para o card (etapa Contrato). */
export async function decisionState(processId: string, org: string): Promise<DecisionState | null> {
  const r = await processRow(processId, org);
  if (!r) return null;
  const f1 = r.enrollment_child?.data?.cadastro_matricula ?? {};
  const neg = await negotiationOf(r.id);
  const ano = anoOf(f1, neg);
  return decisionStateOf(r, neg, await yearOf(org, ano), ano);
}

export async function activesoftPackage(
  processId: string,
  org: string,
): Promise<AsPacote | null> {
  const r = await processRow(processId, org);
  if (!r) return null;
  const ficha1 = r.enrollment_child?.data?.cadastro_matricula ?? {};
  const neg = await negotiationOf(r.id);
  const ano = anoOf(ficha1, neg);
  const year = await yearOf(org, ano);
  const st = decisionStateOf(r, neg, year, ano);
  const nn = neg ? normalizePrime(neg.data) : null;
  return toActiveSoft({
    processo: r.id,
    familia: r.enrollment_family?.data ?? {},
    ficha1,
    turma: r.turma ?? "",
    negociacao: neg?.data ?? null,
    tasks: r.tasks ?? {},
    facts: factsOf(r.enrollment_child?.submitted, ficha1.turma, r.turma),
    decisoes: {
      confirmadas: st.confirmadas,
      diferencas: st.diferencas,
      negociado: nn ? [primeText(nn), nn.opcao_parcelas].filter(Boolean).join(", ") : "",
    },
    primeiroDia: year.primeiroDia,
  });
}

export interface AsAluno {
  id: string;
  aluno: string;
  turma: string;
  familia: string;
}

/** Alunos na etapa Contrato (para a secretaria escolher na extensão). */
export async function activesoftStudents(org: string): Promise<AsAluno[]> {
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(SELECT_OLD)
    .eq("organization_id", org)
    .eq("stage", "contrato")
    .is("archived_at", null)
    .limit(200);
  return ((data ?? []) as unknown as Row[])
    .map((r) => {
      const f1 = r.enrollment_child?.data?.cadastro_matricula ?? {};
      return {
        id: r.id,
        aluno: str(f1.aluno_nome) || "(aluno ainda sem nome)",
        turma: str(f1.turma) || r.turma || "",
        familia: r.enrollment_family?.label ?? "",
      };
    })
    .sort((a, b) => a.aluno.localeCompare(b.aluno, "pt-BR"));
}
