"use server";

import { descontoContrato } from "./activesoft";
import { activesoftPackage } from "./activesoft-server";
import { requireEnrollmentActor } from "./access";

export interface ContractCheck {
  /** Dados que faltam para o ActiveSoft gerar o contrato. */
  pendencias: string[];
  /** "Desconto de 40% (acima de 30%)": apoio à escolha do modelo. */
  desconto: string;
  /** "Prime 2, 13x": o plano que a extensão vai sugerir. */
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
    desconto: descontoContrato(p.matricula.desconto?.percentual),
    plano: p.matricula.plano.sugestao,
  };
}
