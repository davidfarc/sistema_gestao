import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { toActiveSoft, type AsPacote } from "./activesoft";
import { EMPTY_NEGOTIATION, type NegotiationData } from "./negotiation";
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
  enrollment_family: { label: string; data: Answers } | null;
  enrollment_child: {
    data: Record<string, Answers> | null;
    submitted: Record<string, string> | null;
  } | null;
}

const SELECT =
  "id, stage, turma, tasks, enrollment_family(label, data), enrollment_child(data, submitted)";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Negociação que vale: a aceita mais nova; senão, a mais nova não cancelada. */
async function negotiationOf(processId: string): Promise<NegotiationData | null> {
  const { data } = await createAdminClient()
    .from("enrollment_negotiation" as never)
    .select("status, data, version")
    .eq("process_id", processId)
    .order("version", { ascending: false });
  const rows = (data ?? []) as unknown as {
    status: string;
    data: Partial<NegotiationData>;
  }[];
  const n =
    rows.find((r) => r.status === "aceita") ??
    rows.find((r) => r.status !== "cancelada");
  return n ? { ...EMPTY_NEGOTIATION, ...n.data } : null;
}

export async function activesoftPackage(
  processId: string,
  org: string,
): Promise<AsPacote | null> {
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(SELECT)
    .eq("id", processId)
    .eq("organization_id", org)
    .maybeSingle();
  const r = data as unknown as Row | null;
  if (!r) return null;
  const ficha1 = r.enrollment_child?.data?.cadastro_matricula ?? {};
  return toActiveSoft({
    processo: r.id,
    familia: r.enrollment_family?.data ?? {},
    ficha1,
    turma: r.turma ?? "",
    negociacao: await negotiationOf(r.id),
    tasks: r.tasks ?? {},
    facts: factsOf(r.enrollment_child?.submitted, ficha1.turma, r.turma),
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
    .select(SELECT)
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
