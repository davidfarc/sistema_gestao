"use server";

import { headers } from "next/headers";

import { sendMail } from "@/lib/anamnese/mail";
import { driveConfigured } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

import { negotiationHtml } from "./negotiation";
import {
  acceptanceOf,
  appUrl,
  savePdf,
  type NegotiationRow,
} from "./negotiation-pdf";
import { autoAdvance, factsOf, type TaskMap } from "./process";

/** Aceite da ficha de negociação pela família (link único, sem login). */

const COLS =
  "id, organization_id, process_id, version, status, data, terms, token, sent_at, accepted_at, accepted_name, accepted_cpf, accepted_ip, accepted_manual, pdf_file_id";

async function byToken(token: string): Promise<NegotiationRow | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data } = await createAdminClient()
    .from("enrollment_negotiation" as never)
    .select(COLS)
    .eq("token", token)
    .maybeSingle();
  return (data as unknown as NegotiationRow | null) ?? null;
}

export interface PublicNegotiation {
  status: NegotiationRow["status"];
  html: string;
  terms: { id: string; title: string; text: string }[];
  respName: string;
  needsCpf: boolean;
  hasPdf: boolean;
}

export async function loadNegotiation(
  token: string,
): Promise<PublicNegotiation | null> {
  const n = await byToken(token);
  if (!n) return null;
  return {
    status: n.status,
    html: negotiationHtml(n.data, {
      logoUrl: "/brand/logo-colorida.png",
      version: n.version,
      terms: n.terms,
      acceptance: acceptanceOf(n),
    }),
    terms: n.terms,
    respName: n.data.resp_nome,
    needsCpf: true,
    hasPdf: Boolean(n.pdf_file_id) && n.status === "aceita",
  };
}

export async function acceptNegotiation(
  token: string,
  input: { checked: string[]; cpf: string; name: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const n = await byToken(token);
  if (!n) return { ok: false, error: "Link inválido." };
  if (n.status === "aceita") return { ok: true };
  if (n.status !== "enviada")
    return {
      ok: false,
      error:
        "Esta ficha foi substituída por uma versão nova. Peça o link atualizado à escola.",
    };
  if (!n.terms.every((t) => input.checked.includes(t.id)))
    return { ok: false, error: "Marque cada um dos termos para aceitar." };
  const cpf = input.cpf.replace(/\D/g, "");
  if (cpf.length !== 11)
    return { ok: false, error: "Digite o CPF com 11 números." };
  const expected = n.data.resp_cpf.replace(/\D/g, "");
  if (expected && expected !== cpf)
    return {
      ok: false,
      error: "O CPF não confere com o do responsável financeiro desta ficha.",
    };
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.split(" ").length < 2)
    return { ok: false, error: "Digite o seu nome completo." };

  const h = await headers();
  const now = new Date().toISOString();
  const db = createAdminClient();
  const accepted = {
    status: "aceita" as const,
    accepted_at: now,
    accepted_name: name.slice(0, 200),
    accepted_cpf: cpf,
    accepted_ip: (h.get("cf-connecting-ip") ?? h.get("x-forwarded-for") ?? "")
      .split(",")[0]!
      .trim()
      .slice(0, 64),
    accepted_ua: (h.get("user-agent") ?? "").slice(0, 300),
  };
  const { error } = await db
    .from("enrollment_negotiation" as never)
    .update({ ...accepted, updated_at: now } as never)
    .eq("id", n.id)
    .eq("status", "enviada");
  if (error)
    return {
      ok: false,
      error: "Não foi possível registrar o aceite. Tente de novo.",
    };

  // Card: tarefa feita e, se for o caso, anda para Documentos.
  const { data: pr } = await db
    .from("enrollment_process" as never)
    .select("id, stage, tasks, turma, enrollment_child(submitted)")
    .eq("id", n.process_id)
    .single();
  const p = pr as unknown as {
    id: string;
    stage: string;
    tasks: TaskMap;
    turma: string;
    enrollment_child: { submitted: Record<string, string> } | null;
  } | null;
  if (p) {
    const tasks: TaskMap = {
      ...(p.tasks ?? {}),
      negociacao: {
        s: "feito",
        at: now,
        by: `${accepted.accepted_name} (aceite eletrônico)`,
      },
    };
    const stage = autoAdvance(
      p.stage,
      tasks,
      factsOf(p.enrollment_child?.submitted, n.data.turma, p.turma),
    );
    await db
      .from("enrollment_process" as never)
      .update({
        tasks,
        stage,
        updated_at: now,
        ...(stage !== p.stage ? { moved_at: now } : {}),
      } as never)
      .eq("id", p.id);
  }

  // PDF com o selo do aceite e cópia para a família. Falhar aqui não desfaz o aceite.
  if (driveConfigured()) {
    await savePdf({ ...n, ...accepted }).catch((e) =>
      console.error(
        "negociação: PDF do aceite",
        e instanceof Error ? e.message : e,
      ),
    );
  }
  if (n.data.resp_email) {
    const link = `${appUrl()}/negociacao/${token}`;
    await sendMail(
      n.data.resp_email,
      `Cópia da ficha de negociação aceita · ${n.data.aluno}`,
      `<p>Olá, ${name.split(" ")[0]}!</p><p>Registramos o seu aceite da ficha de negociação da matrícula de <strong>${n.data.aluno}</strong>.</p><p>A sua cópia fica neste link, com o PDF para baixar: <a href="${link}">${link}</a></p><p>Escola Eccoprime</p>`,
    ).catch((e) =>
      console.error(
        "negociação: e-mail do aceite",
        e instanceof Error ? e.message : e,
      ),
    );
  }
  return { ok: true };
}
