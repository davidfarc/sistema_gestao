"use server";

import { activesoftPackage } from "./activesoft-server";
import { requireEnrollmentActor } from "./access";

export interface ContractCheck {
  /** Dados que faltam para o ActiveSoft gerar o contrato. */
  pendencias: string[];
  /** "Contrato de descontos especiais (desconto de 40%, acima de 30%)". */
  modelo: string;
  /** "Prime 2, 13x": o que foi negociado; o plano no ActiveSoft é escolha da secretaria. */
  plano: string;
}

/** Conferência da etapa Contrato (card da matrícula). Só lê. */
export async function contractCheck(
  processId: string,
): Promise<ContractCheck | null> {
  const actor = await requireEnrollmentActor();
  const p = await activesoftPackage(processId, actor.organizationId as string);
  if (!p) return null;
  return {
    pendencias: p.pendencias,
    modelo: p.matricula.modeloContrato,
    plano: p.matricula.plano.negociado,
  };
}
