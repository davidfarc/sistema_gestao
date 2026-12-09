import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { applyPrimeRule } from "./form1";
import { normalizePrime, type NegotiationData } from "./negotiation";
import type { Answers } from "./schema";

/**
 * Ficha 1 com os dias de Prime da negociação aceita (OpenSpec
 * `decisoes-no-inicio-matricula`): grava `prime_negociado` nas respostas da
 * criança e aplica a regra. Sem negociação aceita com os dias, volta à regra
 * da turma. Chamado depois de cada aceite e de cada versão nova da negociação.
 * Falhar aqui não desfaz o aceite: só registra no log.
 */
export async function syncFicha1Prime(processId: string): Promise<void> {
  try {
    const db = createAdminClient();
    const { data: proc } = await db
      .from("enrollment_process" as never)
      .select("child_id, enrollment_child(data)")
      .eq("id", processId)
      .maybeSingle();
    const p = proc as unknown as {
      child_id: string;
      enrollment_child: { data: Record<string, Answers> | null } | null;
    } | null;
    if (!p) return;
    const { data: negs } = await db
      .from("enrollment_negotiation" as never)
      .select("data")
      .eq("process_id", processId)
      .eq("status", "aceita")
      .order("version", { ascending: false })
      .limit(1);
    const raw = (negs as unknown as { data: NegotiationData }[] | null)?.[0]?.data;
    const n = raw ? normalizePrime(raw) : null;
    const dias = n && Array.isArray(n.prime_dias) ? n.prime_dias : null;

    const all = p.enrollment_child?.data ?? {};
    const f1: Answers = { ...(all.cadastro_matricula ?? {}) };
    const before = JSON.stringify(f1);
    if (dias) f1.prime_negociado = dias;
    else delete f1.prime_negociado;
    const next = applyPrimeRule(f1);
    if (JSON.stringify(next) === before) return;
    await db
      .from("enrollment_child" as never)
      .update({
        data: { ...all, cadastro_matricula: next },
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", p.child_id);
  } catch (e) {
    console.error("matrícula: Prime da negociação na Ficha 1", e instanceof Error ? e.message : e);
  }
}
