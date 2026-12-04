import "server-only";

import { ForbiddenError, type Actor } from "@ecco/core";

import { requireActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";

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

/** Nome de quem fez (para "feito por" nas tarefas e no histórico). */
export async function actorName(userId: string): Promise<string> {
  const { data } = await createAdminClient()
    .from("app_user")
    .select("name, email")
    .eq("id", userId)
    .maybeSingle();
  const u = data as { name: string | null; email: string | null } | null;
  return u?.name || u?.email || "equipe";
}
