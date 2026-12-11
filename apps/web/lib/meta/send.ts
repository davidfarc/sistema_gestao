import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { listMetaTemplates, metaConfigured, sendMetaTemplate } from "./graph";
import { countVars, type Purpose, type Source } from "./purposes";

/** Texto neutro quando falta o dado de uma variável. */
const FALLBACK: Partial<Record<Source, string>> = {
  responsavel: "família",
  aluno: "seu filho(a)",
  quem_atendeu: "nossa equipe",
  psicologa: "nossa psicóloga",
};

/**
 * Envio de um template da Meta para um uso do sistema. Confere se há template
 * escolhido e APROVADO, monta as variáveis pela fonte de cada uma e registra
 * o envio (com o id da Meta ou o motivo da recusa).
 */
export async function sendPurpose(input: {
  organizationId: string;
  purpose: Purpose;
  phone: string;
  values: Partial<Record<Source, string>>;
  buttonSuffix: string;
  familyId?: string;
  cardId?: string;
  sentBy?: string | null;
}): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  if (!metaConfigured()) return { ok: false, error: "A API oficial do WhatsApp ainda não está configurada (token da Meta)." };
  const db = createAdminClient();
  const { data: use } = await db
    .from("wa_template_use" as never)
    .select("template:template_id(name, language, status, variables, body)")
    .eq("organization_id", input.organizationId)
    .eq("purpose", input.purpose)
    .maybeSingle();
  const tpl = (use as unknown as { template: { name: string; language: string; status: string; variables: Source[]; body: string } | null } | null)?.template;
  if (!tpl) return { ok: false, error: "Nenhum template escolhido para este envio (Configurações → WhatsApp oficial)." };
  if (tpl.status !== "APPROVED") {
    // Pode ter sido aprovado há pouco: confere na Meta antes de recusar.
    const live = await listMetaTemplates();
    const m = live.ok ? live.templates.find((t) => t.name === tpl.name && t.language === tpl.language) : undefined;
    if (m) {
      tpl.status = m.status;
      await db
        .from("wa_template" as never)
        .update({ status: m.status, meta_id: m.id, updated_at: new Date().toISOString() } as never)
        .eq("organization_id", input.organizationId)
        .eq("name", tpl.name)
        .eq("language", tpl.language);
    }
    if (tpl.status !== "APPROVED") return { ok: false, error: `O template "${tpl.name}" ainda não foi aprovado pela Meta (${tpl.status}).` };
  }

  if ((tpl.variables ?? []).length !== (countVars(tpl.body ?? "") ?? -1))
    return { ok: false, error: `Falta dizer de onde vem cada variável do template "${tpl.name}" (Configurações → WhatsApp oficial).` };

  const phone = input.phone.replace(/\D/g, "");
  const to = phone.length === 10 || phone.length === 11 ? `55${phone}` : phone;
  if (to.length < 12) return { ok: false, error: "Telefone inválido para o WhatsApp." };

  // Nunca manda o rótulo da variável ("Nome do aluno") para a família: sem o
  // dado, usa um texto neutro que cabe na frase.
  const bodyParams = (tpl.variables ?? []).map(
    (s) => (input.values[s] || (s === "escola" ? "Eccoprime" : "")).trim() || FALLBACK[s] || "-",
  );
  const r = await sendMetaTemplate({ to, name: tpl.name, language: tpl.language, bodyParams, buttonSuffix: input.buttonSuffix });
  await db.from("wa_send_log" as never).insert({
    organization_id: input.organizationId,
    purpose: input.purpose,
    template_name: tpl.name,
    to_phone: `+${to}`,
    family_id: input.familyId ?? null,
    card_id: input.cardId ?? null,
    meta_message_id: r.ok ? r.messageId : null,
    error: r.ok ? null : r.error,
    sent_by: input.sentBy ?? null,
  } as never);
  // Número que a Meta reconheceu como WhatsApp (pode vir sem o 9 em contas antigas).
  return r.ok ? { ok: true, to: `+${r.waId || to}` } : { ok: false, error: `A Meta recusou: ${r.error}` };
}

/** Pesquisa pós-reunião pela Meta (chamada depois que a secretaria confirma o telefone). */
export async function sendSurveyByMeta(cardId: string): Promise<{ ok: true; to?: string } | { ok: false; error: string }> {
  const db = createAdminClient();
  const { data } = await db
    .from("meeting_survey" as never)
    .select("organization_id, participant, phone, token, confirmed_by")
    .eq("card_id", cardId)
    .eq("status", "enviada")
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const s = data as { organization_id: string; participant: string; phone: string; token: string; confirmed_by: string | null } | null;
  if (!s?.token) return { ok: false, error: "Pesquisa não encontrada." };
  const { data: use } = await db.from("wa_template_use" as never).select("purpose").eq("organization_id", s.organization_id).eq("purpose", "pesquisa_reuniao").maybeSingle();
  if (!use) return { ok: true }; // sem template da Meta: o Luix já enviou
  const { data: who } = await db.from("assignment").select("user:user_id(name)").eq("card_id", cardId).is("stage_id", null).maybeSingle();
  const attended = ((who as unknown as { user: { name: string | null } | null } | null)?.user?.name ?? "").trim();
  return sendPurpose({
    organizationId: s.organization_id,
    purpose: "pesquisa_reuniao",
    phone: s.phone,
    values: { responsavel: s.participant.split(" ")[0] ?? "", quem_atendeu: attended.split(" ")[0] || "a equipe" },
    buttonSuffix: s.token,
    cardId,
    sentBy: s.confirmed_by,
  });
}
