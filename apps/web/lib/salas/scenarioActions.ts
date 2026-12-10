"use server";

import { provisionAndGetActor } from "@/lib/actor";
import { normalizeState } from "@/lib/salas/logic";
import { buildScenarioState, MAX_SCENARIOS, type ScenarioMeta } from "@/lib/salas/scenario";
import { createAdminClient } from "@/lib/supabase/admin";

// Cenários salvos da Gestão de Vila (migration 0092). Só o servidor lê e grava;
// quem pode é a gestão: Gestor, Gestor de área ou Gestor Master, e que também
// tenha acesso à Gestão de Vila.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const PLANNER_ROLES = new Set(["gestor", "area", "master"]);

/** Quem planeja: devolve organização e usuário, ou null se a pessoa não puder. */
async function planner(): Promise<{ org: string; user: string } | null> {
  const actor = await provisionAndGetActor();
  if (!actor?.isInternal || !actor.permissions.has("salas:manage")) return null;
  const db = createAdminClient();
  const { data } = await db.from("user_role").select("role(slug)").eq("user_id", actor.userId as string);
  const isManager = (data ?? []).some((row) => {
    const role = (row as { role: { slug: string | null } | { slug: string | null }[] | null }).role;
    return (Array.isArray(role) ? role : role ? [role] : []).some((r) => PLANNER_ROLES.has(r.slug ?? ""));
  });
  return isManager ? { org: actor.organizationId as string, user: actor.userId as string } : null;
}

/** Para a tela decidir se mostra os cenários salvos. */
export async function canPlanSalas(): Promise<boolean> {
  return (await planner()) !== null;
}

const DENIED = "Os cenários de planejamento são da gestão (Gestor ou Gestor de área).";

export async function listScenarios(): Promise<ScenarioMeta[]> {
  const who = await planner();
  if (!who) return [];
  const db = createAdminClient();
  const { data } = await db
    .from("sala_scenario")
    .select("id, name, year, updated_at")
    .eq("organization_id", who.org)
    .order("year", { ascending: false })
    .order("name");
  return (data ?? []).map((r) => ({ id: r.id as string, name: r.name as string, year: r.year as string, updatedAt: r.updated_at as string }));
}

export async function loadScenario(id: string): Promise<Record<string, unknown> | null> {
  const who = await planner();
  if (!who) return null;
  const db = createAdminClient();
  const { data } = await db.from("sala_scenario").select("state").eq("id", id).eq("organization_id", who.org).maybeSingle();
  return (data?.state as Record<string, unknown>) ?? null;
}

/** Estado inicial copiado do Real, para o ano letivo pedido. */
async function copyFromReal(org: string, year: string) {
  const db = createAdminClient();
  const { data } = await db.from("sala_state").select("state").eq("organization_id", org).maybeSingle();
  return buildScenarioState(normalizeState((data?.state as Record<string, unknown>) ?? null), year);
}

export async function createScenario(name: string, year: string): Promise<Result<{ scenario: ScenarioMeta }>> {
  const who = await planner();
  if (!who) return { ok: false, error: DENIED };
  const nm = name.trim().slice(0, 60);
  if (!nm) return { ok: false, error: "Dê um nome ao cenário." };
  if (!/^\d{4}$/.test(year)) return { ok: false, error: "Ano letivo inválido." };

  const db = createAdminClient();
  const { data: existing } = await db.from("sala_scenario").select("name, year").eq("organization_id", who.org);
  if ((existing ?? []).length >= MAX_SCENARIOS) {
    return { ok: false, error: `O limite é de ${MAX_SCENARIOS} cenários. Exclua um que não usa mais.` };
  }
  if ((existing ?? []).some((e) => e.year === year && String(e.name).toLowerCase() === nm.toLowerCase())) {
    return { ok: false, error: `Já existe um cenário "${nm}" em ${year}.` };
  }
  const state = await copyFromReal(who.org, year);
  const { data, error } = await db
    .from("sala_scenario")
    .insert({ organization_id: who.org, name: nm, year, state, created_by: who.user, updated_by: who.user })
    .select("id, name, year, updated_at")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Não foi possível criar o cenário." };
  return { ok: true, scenario: { id: data.id, name: data.name, year: data.year, updatedAt: data.updated_at } };
}

/** Recomeça o cenário: recopia salas, equipe e alunos do Real. */
export async function resetScenario(id: string): Promise<Result> {
  const who = await planner();
  if (!who) return { ok: false, error: DENIED };
  const db = createAdminClient();
  const { data: row } = await db.from("sala_scenario").select("year").eq("id", id).eq("organization_id", who.org).maybeSingle();
  if (!row) return { ok: false, error: "Cenário não encontrado." };
  const state = await copyFromReal(who.org, row.year as string);
  const { error } = await db
    .from("sala_scenario")
    .update({ state, updated_by: who.user, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", who.org);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function renameScenario(id: string, name: string): Promise<Result> {
  const who = await planner();
  if (!who) return { ok: false, error: DENIED };
  const nm = name.trim().slice(0, 60);
  if (!nm) return { ok: false, error: "Dê um nome ao cenário." };
  const db = createAdminClient();
  const { error } = await db.from("sala_scenario").update({ name: nm }).eq("id", id).eq("organization_id", who.org);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteScenario(id: string): Promise<Result> {
  const who = await planner();
  if (!who) return { ok: false, error: DENIED };
  const db = createAdminClient();
  const { error } = await db.from("sala_scenario").delete().eq("id", id).eq("organization_id", who.org);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Grava UM caminho do cenário (mesma semântica de `salasWrite`). */
export async function scenarioWrite(id: string, path: string, value: unknown): Promise<Result> {
  const who = await planner();
  if (!who) return { ok: false, error: DENIED };
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return { ok: false, error: "Caminho vazio." };
  const db = createAdminClient();
  const { data, error } = await db.rpc("sala_scenario_set", {
    p_id: id,
    p_org: who.org,
    p_path: parts,
    p_value: value === undefined ? null : value,
    p_user: who.user,
  });
  if (error) return { ok: false, error: error.message };
  if (data !== true) return { ok: false, error: "Este cenário não existe mais (foi excluído por outra pessoa)." };
  return { ok: true };
}
