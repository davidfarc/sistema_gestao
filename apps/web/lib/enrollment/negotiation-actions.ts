"use server";

import { randomBytes } from "node:crypto";

import { sendMail } from "@/lib/anamnese/mail";
import { driveConfigured } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

import { actorName, requireEnrollmentActor } from "./access";
import {
  esc,
  EMPTY_NEGOTIATION,
  negotiationSummary,
  negotiationTerms,
  normalizePrime,
  schoolYears,
  type NegotiationData,
} from "./negotiation";
import { appUrl, savePdf, stamp, type NegotiationRow } from "./negotiation-pdf";
import { primeFixedDays } from "./prime";
import { syncFicha1Prime } from "./prime-sync";
import { patchTasks, SYSTEM_NA } from "./process-auto";
import type { Answers } from "./schema";

/**
 * Ficha de negociação, lado da equipe (migration 0079). Qualquer pessoa com
 * acesso às matrículas cria, edita e envia (decisão do David, por enquanto).
 */

export interface NegotiationView {
  id: string;
  version: number;
  status: NegotiationRow["status"];
  data: NegotiationData;
  link: string;
  sentAt: string;
  acceptedAt: string;
  acceptance: string;
  pdfUrl: string;
}

const COLS =
  "id, organization_id, process_id, version, status, data, terms, token, sent_at, accepted_at, accepted_name, accepted_cpf, accepted_ip, accepted_manual, pdf_file_id";
const MISSING =
  "A ficha de negociação ainda não está ativa (falta aplicar a migration 0079).";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function view(n: NegotiationRow): NegotiationView {
  return {
    id: n.id,
    version: n.version,
    status: n.status,
    data: { ...EMPTY_NEGOTIATION, ...n.data },
    link: n.token ? `${appUrl()}/negociacao/${n.token}` : "",
    sentAt: n.sent_at ? stamp(n.sent_at) : "",
    acceptedAt: n.accepted_at ? stamp(n.accepted_at) : "",
    acceptance:
      n.status !== "aceita"
        ? ""
        : n.accepted_manual
          ? "Ficha assinada à mão, anexada pela escola"
          : `Aceite eletrônico de ${n.accepted_name} (CPF final ${n.accepted_cpf.slice(-2)})`,
    pdfUrl: n.pdf_file_id
      ? `https://drive.google.com/file/d/${n.pdf_file_id}/view`
      : "",
  };
}

async function processOf(processId: string, org: string) {
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select(
      "id, turma, family_id, child_id, enrollment_family(data), enrollment_child(data, submitted)",
    )
    .eq("id", processId)
    .eq("organization_id", org)
    .maybeSingle();
  return data as {
    id: string;
    turma: string;
    family_id: string;
    child_id: string;
    enrollment_family: { data: Answers } | null;
    enrollment_child: {
      data: Record<string, Answers>;
      submitted: Record<string, string> | null;
    } | null;
  } | null;
}

/** A negociação valendo do card (ou um rascunho novo, já preenchido com o que se sabe) e as versões antigas. */
export async function getNegotiation(processId: string): Promise<
  | {
      ok: true;
      current: NegotiationView | null;
      draft: NegotiationData;
      history: NegotiationView[];
      drive: boolean;
    }
  | { ok: false; error: string }
> {
  const actor = await requireEnrollmentActor();
  const org = actor.organizationId as string;
  const p = await processOf(processId, org);
  if (!p) return { ok: false, error: "Card não encontrado." };
  const { data, error } = await createAdminClient()
    .from("enrollment_negotiation" as never)
    .select(COLS)
    .eq("process_id", processId)
    .order("version", { ascending: false });
  if (error)
    return {
      ok: false,
      error: error.message.includes("enrollment_negotiation")
        ? MISSING
        : error.message,
    };
  const rows = (data ?? []) as unknown as NegotiationRow[];
  const live = rows.find((r) => r.status !== "cancelada") ?? null;

  const fam = p.enrollment_family?.data ?? {};
  const f1 = p.enrollment_child?.data?.cadastro_matricula ?? {};
  const fin = str(fam.fin_quem);
  const finPrefix =
    fin === "Pai"
      ? "pai"
      : fin === "Outra pessoa"
        ? "fin"
        : fin === "Mãe"
          ? "mae"
          : "";
  const draft: NegotiationData = live
    ? { ...EMPTY_NEGOTIATION, ...live.data }
    : {
        ...EMPTY_NEGOTIATION,
        ano: str(f1.ano_letivo) || schoolYears().preferred,
        aluno: str(f1.aluno_nome),
        turma: str(f1.turma) || p.turma,
        prime_dias: primeFixedDays(str(f1.turma) || p.turma),
        resp_nome:
          (finPrefix && str(fam[`${finPrefix}_nome`])) || str(fam.contato_nome),
        resp_cpf: finPrefix ? str(fam[`${finPrefix}_cpf`]) : "",
        resp_email:
          (finPrefix && str(fam[`${finPrefix}_email`])) || str(fam.fam_email),
        resp_celular:
          (finPrefix && str(fam[`${finPrefix}_celular`])) ||
          str(fam.fam_celular),
      };
  return {
    ok: true,
    current: live ? view(live) : null,
    draft,
    history: rows.filter((r) => r !== live).map(view),
    drive: driveConfigured(),
  };
}

function cleanData(d: NegotiationData): NegotiationData {
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0
      ? Math.round(v * 100) / 100
      : null;
  return normalizePrime({
    ...EMPTY_NEGOTIATION,
    ano: str(d.ano).slice(0, 4),
    guardian_id: str(d.guardian_id) || undefined,
    resp_nome: str(d.resp_nome).slice(0, 200),
    resp_cpf:
      str(d.resp_cpf).replace(/\D/g, "").slice(0, 11) ||
      str(d.resp_cpf).slice(0, 30),
    resp_email: str(d.resp_email).toLowerCase().slice(0, 200),
    resp_celular: str(d.resp_celular).slice(0, 30),
    aluno: str(d.aluno).slice(0, 200),
    turma: str(d.turma).slice(0, 60),
    filhos: str(d.filhos).slice(0, 10),
    prime: str(d.prime).slice(0, 20),
    prime_dias: Array.isArray(d.prime_dias)
      ? d.prime_dias.filter((x): x is string => typeof x === "string").slice(0, 5)
      : null,
    aluno_especial: d.aluno_especial === true,
    prime_valor: num(d.prime_valor),
    valor_12x: num(d.valor_12x),
    valor_13x: num(d.valor_13x),
    opcao_parcelas: d.opcao_parcelas === "12x" || d.opcao_parcelas === "13x" ? d.opcao_parcelas : "",
    valor_outro: str(d.valor_outro).slice(0, 120),
    primeira_parcela: str(d.primeira_parcela).slice(0, 40),
    desconto_mensalidade: num(d.desconto_mensalidade),
    desconto_periodo: str(d.desconto_periodo).slice(0, 120),
    forma_pagamento: str(d.forma_pagamento).slice(0, 30),
    valor_pagamento: num(d.valor_pagamento),
    vencimento: str(d.vencimento).slice(0, 2),
    oficinas: (Array.isArray(d.oficinas) ? d.oficinas : [])
      .slice(0, 3)
      .map((o) => str(o).slice(0, 80)),
    autorizado_por: str(d.autorizado_por).slice(0, 120),
    observacoes: str(d.observacoes).slice(0, 1500),
  });
}

/** Mesmo conteúdo (o banco pode devolver as chaves em outra ordem). */
function sameData(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(norm)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v as object)
              .sort()
              .map((k) => [k, norm((v as Record<string, unknown>)[k])]),
          )
        : v;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * Salva a ficha. Rascunho: atualiza. Já enviada ou aceita: vira uma VERSÃO
 * NOVA (a anterior fica cancelada no histórico) e precisa de novo aceite.
 */
export async function saveNegotiation(
  processId: string,
  input: NegotiationData,
): Promise<{ ok: true; newVersion: boolean } | { ok: false; error: string }> {
  const actor = await requireEnrollmentActor();
  const org = actor.organizationId as string;
  const p = await processOf(processId, org);
  if (!p) return { ok: false, error: "Card não encontrado." };
  const d = cleanData(input);
  if (!d.resp_nome || !d.aluno || !d.turma || !/^\d{4}$/.test(d.ano))
    return {
      ok: false,
      error: "Preencha ano, responsável financeiro, aluno e turma.",
    };
  if (d.resp_cpf && !/^\d{11}$/.test(d.resp_cpf))
    return { ok: false, error: "CPF do responsável financeiro inválido." };
  if (
    d.vencimento &&
    !(Number(d.vencimento) >= 1 && Number(d.vencimento) <= 31)
  )
    return { ok: false, error: "Dia de vencimento inválido." };

  const db = createAdminClient();
  const { data, error } = await db
    .from("enrollment_negotiation" as never)
    .select(COLS)
    .eq("process_id", processId)
    .order("version", { ascending: false });
  if (error)
    return {
      ok: false,
      error: error.message.includes("enrollment_negotiation")
        ? MISSING
        : error.message,
    };
  const rows = (data ?? []) as unknown as NegotiationRow[];
  const live = rows.find((r) => r.status !== "cancelada");
  const now = new Date().toISOString();
  // Nada mudou: não cria versão nova (nem pede novo aceite).
  if (live && live.status !== "rascunho" && sameData(live.data, d))
    return { ok: true, newVersion: false };
  const who = await actorName(actor.userId as string);

  await db
    .from("enrollment_process" as never)
    .update({ turma: d.turma, updated_at: now } as never)
    .eq("id", processId);
  // Ficha 1 ainda não enviada: a turma da negociação vale para o card todo
  // (segmento da anamnese, sondagem). Depois do envio, manda a ficha.
  const kid = p.enrollment_child;
  if (kid && !kid.submitted?.cadastro_matricula) {
    const f1 = kid.data?.cadastro_matricula ?? {};
    if (f1.turma !== d.turma)
      await db
        .from("enrollment_child" as never)
        .update({
          data: { ...kid.data, cadastro_matricula: { ...f1, turma: d.turma } },
        } as never)
        .eq("id", p.child_id);
  }

  if (live?.status === "rascunho") {
    const { error: e } = await db
      .from("enrollment_negotiation" as never)
      .update({
        data: d,
        terms: negotiationTerms(d.ano),
        updated_at: now,
      } as never)
      .eq("id", live.id);
    return e
      ? { ok: false, error: e.message }
      : { ok: true, newVersion: false };
  }
  if (live) {
    await db
      .from("enrollment_negotiation" as never)
      .update({ status: "cancelada", updated_at: now } as never)
      .eq("id", live.id);
    if (live.status === "aceita") await syncFicha1Prime(processId);
    // Card volta a esperar o aceite da versão nova (os arquivos ficam).
    await patchTasks(processId, (tasks) => {
      const files = tasks.negociacao?.files;
      if (files?.length) tasks.negociacao = { files };
      else delete tasks.negociacao;
    });
  } else {
    // Primeira negociação depois de o sistema ter marcado "não se aplica":
    // volta a esperar o aceite.
    await patchTasks(processId, (tasks) => {
      if (tasks.negociacao?.by !== SYSTEM_NA) return;
      const files = tasks.negociacao.files;
      if (files?.length) tasks.negociacao = { files };
      else delete tasks.negociacao;
    });
  }
  const { error: e } = await db.from("enrollment_negotiation" as never).insert({
    organization_id: org,
    process_id: processId,
    version: (rows[0]?.version ?? 0) + 1,
    status: "rascunho",
    data: d,
    terms: negotiationTerms(d.ano),
    created_by: actor.userId,
    created_by_name: who === "equipe" ? "" : who,
  } as never);
  return e
    ? { ok: false, error: e.message }
    : { ok: true, newVersion: Boolean(live) };
}

/** Gera o link do aceite e manda por e-mail ao responsável financeiro (se houver e-mail). */
export async function sendNegotiation(
  processId: string,
): Promise<
  | { ok: true; link: string; emailed: string; pdf: boolean }
  | { ok: false; error: string }
> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  const { data } = await db
    .from("enrollment_negotiation" as never)
    .select(COLS)
    .eq("process_id", processId)
    .eq("organization_id", actor.organizationId as string)
    .in("status", ["rascunho", "enviada"])
    .maybeSingle();
  const n = data as unknown as NegotiationRow | null;
  if (!n)
    return { ok: false, error: "Salve a ficha de negociação antes de enviar." };
  const token = n.token ?? randomBytes(32).toString("hex");
  const now = new Date().toISOString();
  const { error } = await db
    .from("enrollment_negotiation" as never)
    .update({
      token,
      status: "enviada",
      sent_at: now,
      updated_at: now,
    } as never)
    .eq("id", n.id);
  if (error) return { ok: false, error: error.message };
  const link = `${appUrl()}/negociacao/${token}`;

  // PDF para a pasta do aluno (a versão enviada). Falhar aqui não impede o envio.
  let pdf = false;
  if (driveConfigured()) {
    pdf = await savePdf({ ...n, token, status: "enviada" })
      .then(() => true)
      .catch(
        (e) => (
          console.error("negociação: PDF", e instanceof Error ? e.message : e),
          false
        ),
      );
  }

  let emailed = "";
  if (n.data.resp_email) {
    const resumo = negotiationSummary(n.data)
      .map((l) => `<li>${esc(l)}</li>`)
      .join("");
    await sendMail(
      n.data.resp_email,
      `Ficha de negociação · ${n.data.aluno} · Matrícula ${n.data.ano}`,
      `<p>Olá, ${esc(n.data.resp_nome.split(" ")[0])}!</p><p>Segue a ficha de negociação da matrícula de <strong>${esc(n.data.aluno)}</strong> (${esc(n.data.turma)}) na Escola Eccoprime:</p><ul>${resumo}</ul><p>Para confirmar, abra o link abaixo, leia os termos e dê o seu aceite:</p><p><a href="${link}">${link}</a></p><p>Depois do aceite, você recebe uma cópia em PDF.</p><p>Escola Eccoprime</p>`,
    )
      .then(() => (emailed = n.data.resp_email))
      .catch((e) =>
        console.error("negociação: e-mail", e instanceof Error ? e.message : e),
      );
  }
  return { ok: true, link, emailed, pdf };
}

/** Gera o PDF de novo (ex.: o Drive falhou na hora do aceite). */
export async function regenerateNegotiationPdf(
  processId: string,
): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireEnrollmentActor();
  const { data } = await createAdminClient()
    .from("enrollment_negotiation" as never)
    .select(COLS)
    .eq("process_id", processId)
    .eq("organization_id", actor.organizationId as string)
    .neq("status", "cancelada")
    .maybeSingle();
  const n = data as unknown as NegotiationRow | null;
  if (!n) return { ok: false, error: "Sem ficha de negociação." };
  try {
    await savePdf(n);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Não foi possível gerar o PDF.",
    };
  }
}
