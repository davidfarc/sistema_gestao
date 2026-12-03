import "server-only";

import { ForbiddenError, type Actor } from "@ecco/core";

import { requireActor } from "@/lib/actor";

/**
 * Quem cuida das matrículas (fichas, processos, histórico). Desde 03/12 as
 * Matrículas ficam em Novos alunos: entra quem acessa Novos alunos e, por
 * transição, quem já tinha a Gestão de Vila.
 */
export function canManageEnrollment(actor: Actor | null | undefined): boolean {
  const p = actor?.permissions;
  return Boolean(
    p &&
    (p.has("novos:access") || p.has("novos:manage") || p.has("salas:manage")),
  );
}

export async function requireEnrollmentActor(): Promise<Actor> {
  const actor = await requireActor();
  if (!canManageEnrollment(actor))
    throw new ForbiddenError("Sem acesso às matrículas.");
  return actor;
}
