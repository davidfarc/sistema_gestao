"use server";

import { createAdminClient } from "@/lib/supabase/admin";

import { activesoftPackage, decisionState, type DecisionState } from "./activesoft-server";
import { actorName, requireEnrollmentActor } from "./access";
import type { Decisoes } from "./decisoes";
import { TURMAS } from "./form1";

export interface ContractCheck {
  /** Dados que faltam para o ActiveSoft gerar o contrato. */
  pendencias: string[];
  /** "Contrato de descontos especiais (desconto de 40%, acima de 30%)". */
  modelo: string;
  /** "Prime 2 (segunda e quarta), 13x": o que foi negociado. */
  plano: string;
  /** Turma, plano e contrato: sugestão, confirmação e diferenças. */
  decisoes: DecisionState | null;
}

/** Conferência da etapa Contrato (card da matrícula). Só lê. */
export async function contractCheck(
  processId: string,
): Promise<ContractCheck | null> {
  const actor = await requireEnrollmentActor();
  const org = actor.organizationId as string;
  const [p, d] = await Promise.all([
    activesoftPackage(processId, org),
    decisionState(processId, org),
  ]);
  if (!p) return null;
  return {
    pendencias: p.pendencias,
    modelo: p.matricula.modeloContrato,
    plano: p.matricula.plano.negociado,
    decisoes: d,
  };
}

/**
 * "Confirmar decisões": a secretaria confirma (ou corrige) a turma e o plano
 * sugeridos; o contrato vem da % de desconto. Travado depois de "Contrato
 * emitido".
 */
export async function confirmDecisions(
  processId: string,
  input: { turma: string; plano: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireEnrollmentActor();
  const org = actor.organizationId as string;
  const st = await decisionState(processId, org);
  if (!st) return { ok: false, error: "Card não encontrado." };
  if (st.travado)
    return { ok: false, error: "O contrato já foi emitido: as decisões não mudam mais." };
  if (!st.negociacaoAceita)
    return { ok: false, error: "Falta a negociação aceita pela família." };
  const turma = input.turma.trim();
  if (!TURMAS.includes(turma))
    return { ok: false, error: "Escolha a turma (com A/B quando houver)." };
  const plano = input.plano.trim();
  if (!plano) return { ok: false, error: "Escolha o plano de pagamento." };
  if (!st.planos.includes(plano))
    return {
      ok: false,
      error: `Plano fora da lista de ${st.ano}: importe os planos em Configurações → Integrações.`,
    };
  const s = st.sugestao;
  const decisoes: Decisoes = {
    turma,
    turmaSugerida: s.turmaSugerida,
    plano,
    contratoEspecial: s.contratoEspecial,
    contrato: s.contrato,
    primeN: s.primeN,
    opcao: s.opcao,
    especial: s.especial,
    negociacaoVersao: s.negociacaoVersao,
  };
  const now = new Date().toISOString();
  const { error } = await createAdminClient()
    .from("enrollment_process" as never)
    .update({
      decisoes,
      decisoes_por: await actorName(actor.userId as string),
      decisoes_em: now,
      updated_at: now,
    } as never)
    .eq("id", processId)
    .eq("organization_id", org);
  if (error)
    return {
      ok: false,
      error: /decisoes/.test(error.message)
        ? "Falta aplicar a migration 0091 no Supabase."
        : error.message,
    };
  return { ok: true };
}
