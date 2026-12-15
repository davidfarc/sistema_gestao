"use server";

import { provisionAndGetActor } from "@/lib/actor";

import { loadAbsenceAlerts } from "./presencaSync";
import type { BuscaAtivaAlert } from "./types";

/** Alertas de faltas seguidas pela catraca (equipe interna, como a Gestão de Vila). */
export async function buscaAtivaAlerts(): Promise<{ alerts: BuscaAtivaAlert[]; missing?: boolean }> {
  const actor = await provisionAndGetActor();
  if (!actor?.isInternal || !actor.organizationId) return { alerts: [] };
  return loadAbsenceAlerts(actor.organizationId as string);
}
