"use server";

import { ForbiddenError } from "@ecco/core";

import { requireActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";

import { actorName } from "./access";
import { parsePlanoPagamento, type Importacao } from "./planos";

/**
 * Catálogo dos planos do ActiveSoft e 1º dia letivo, por ano (Configurações →
 * Integrações). Só a gestão das matrículas (novos:manage) muda.
 */

export interface AnoActivesoft {
  ano: string;
  planos: number;
  primeiroDia: string; // "2027-01-20" ou ""
  importadoEm: string;
  importadoPor: string;
  resumo: Importacao["resumo"] | null;
}

async function requireManager() {
  const actor = await requireActor();
  if (!actor.permissions.has("novos:manage"))
    throw new ForbiddenError("Só a gestão das matrículas muda os planos do ActiveSoft.");
  return actor;
}

const MISSING =
  "Falta aplicar a migration 0091 (planos do ActiveSoft) no Supabase.";

export async function listActivesoftYears(): Promise<
  { ok: true; anos: AnoActivesoft[] } | { ok: false; error: string }
> {
  const actor = await requireManager();
  const org = actor.organizationId as string;
  const db = createAdminClient();
  const [{ data: years, error }, { data: plans }] = await Promise.all([
    db.from("activesoft_year" as never).select("ano, primeiro_dia, resumo, importado_em, importado_por").eq("organization_id", org),
    db.from("activesoft_payment_plan" as never).select("ano").eq("organization_id", org),
  ]);
  if (error) return { ok: false, error: error.message.includes("activesoft_") ? MISSING : error.message };
  const count = new Map<string, number>();
  for (const p of (plans ?? []) as unknown as { ano: string }[])
    count.set(p.ano, (count.get(p.ano) ?? 0) + 1);
  const anos = ((years ?? []) as unknown as {
    ano: string;
    primeiro_dia: string | null;
    resumo: Importacao["resumo"] | Record<string, never>;
    importado_em: string | null;
    importado_por: string;
  }[]).map((y) => ({
    ano: y.ano,
    planos: count.get(y.ano) ?? 0,
    primeiroDia: y.primeiro_dia ?? "",
    importadoEm: y.importado_em ?? "",
    importadoPor: y.importado_por,
    resumo: "total" in y.resumo ? (y.resumo as Importacao["resumo"]) : null,
  }));
  return { ok: true, anos: anos.sort((a, b) => b.ano.localeCompare(a.ano)) };
}

/** Lê o arquivo (já decodificado no navegador) e troca o catálogo do ano. */
export async function importActivesoftPlans(
  texto: string,
  anoInformado: string,
): Promise<{ ok: true; ano: string; resumo: Importacao["resumo"] } | { ok: false; error: string }> {
  const actor = await requireManager();
  if (texto.length > 5_000_000) return { ok: false, error: "Arquivo grande demais." };
  const imp = parsePlanoPagamento(texto);
  if (!imp) return { ok: false, error: "Arquivo não reconhecido: exporte de novo os planos no ActiveSoft." };
  const ano = /^\d{4}$/.test(anoInformado) ? anoInformado : imp.ano;
  if (!/^\d{4}$/.test(ano)) return { ok: false, error: "Informe o ano letivo dos planos." };
  const who = await actorName(actor.userId as string);
  const { error } = await createAdminClient().rpc("activesoft_plans_replace" as never, {
    p_org: actor.organizationId,
    p_ano: ano,
    p_plans: imp.planos,
    p_resumo: imp.resumo,
    p_por: who,
  } as never);
  if (error)
    return { ok: false, error: error.message.includes("activesoft_") ? MISSING : error.message };
  return { ok: true, ano, resumo: imp.resumo };
}

/** 1º dia letivo do ano: "Data da primeira presença" no passo 2 da Nova matrícula. */
export async function setFirstSchoolDay(
  ano: string,
  dia: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireManager();
  if (!/^\d{4}$/.test(ano)) return { ok: false, error: "Ano inválido." };
  if (dia && !(/^\d{4}-\d{2}-\d{2}$/.test(dia) && dia.startsWith(ano)))
    return { ok: false, error: `Use uma data de ${ano}.` };
  const { error } = await createAdminClient()
    .from("activesoft_year" as never)
    .upsert(
      {
        organization_id: actor.organizationId,
        ano,
        primeiro_dia: dia || null,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "organization_id,ano" },
    );
  return error
    ? { ok: false, error: error.message.includes("activesoft_") ? MISSING : error.message }
    : { ok: true };
}
