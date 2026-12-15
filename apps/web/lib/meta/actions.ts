"use server";

import { requireActor } from "@/lib/actor";
import { familyPhone } from "@/lib/enrollment/contact";
import { requireEnrollmentActor } from "@/lib/enrollment/access";
import { linkValid } from "@/lib/enrollment/family-link";
import { FORM_PATH } from "@/lib/enrollment/forms";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  createMetaTemplate,
  listMetaTemplates,
  metaConfigured,
  metaDiagnose,
} from "./graph";
import {
  countVars,
  PURPOSES,
  SOURCES,
  type Purpose,
  type Source,
} from "./purposes";
import { sendPurpose } from "./send";

/**
 * Configurações → WhatsApp oficial: cadastro dos templates na Meta, escolha do
 * template de cada envio e o envio das fichas de matrícula.
 */

export interface TemplateRow {
  id: string;
  name: string;
  language: string;
  category: string;
  purpose: Purpose | null;
  body: string;
  variables: Source[];
  buttonText: string;
  status: string;
  rejectedReason: string | null;
}

const appUrl = () =>
  (process.env.APP_URL ?? "https://gestao.eccoprime.com.br").replace(
    /\/+$/,
    "",
  );

export async function loadOfficial(): Promise<{
  configured: boolean;
  wabaId: string;
  phoneId: string;
  appUrl: string;
  templates: TemplateRow[];
  uses: Partial<Record<Purpose, string>>;
  familyQueue: { enabled: boolean; startedAt: string | null } | null;
  pending?: string;
}> {
  const actor = await requireActor("board:configure");
  const db = createAdminClient();
  const [{ data: t, error }, { data: u }, { data: q, error: qErr }] = await Promise.all([
    db
      .from("wa_template" as never)
      .select("*")
      .eq("organization_id", actor.organizationId as string)
      .order("created_at", { ascending: false }),
    db
      .from("wa_template_use" as never)
      .select("purpose, template_id")
      .eq("organization_id", actor.organizationId as string),
    db
      .from("enrollment_message_setting" as never)
      .select("enabled, started_at")
      .eq("organization_id", actor.organizationId as string)
      .maybeSingle(),
  ]);
  const qs = q as { enabled: boolean; started_at: string | null } | null;
  const uses: Partial<Record<Purpose, string>> = {};
  for (const r of (u ?? []) as unknown as {
    purpose: Purpose;
    template_id: string;
  }[])
    uses[r.purpose] = r.template_id;
  return {
    configured: metaConfigured(),
    wabaId: process.env.META_WABA_ID ?? "",
    phoneId: process.env.META_PHONE_NUMBER_ID ?? "",
    appUrl: appUrl(),
    templates: ((t ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      language: r.language as string,
      category: r.category as string,
      purpose: (r.purpose as Purpose | null) ?? null,
      body: r.body as string,
      variables: (r.variables as Source[]) ?? [],
      buttonText: (r.button_text as string) ?? "",
      status: r.status as string,
      rejectedReason: (r.rejected_reason as string | null) ?? null,
    })),
    uses,
    familyQueue: qErr
      ? null
      : { enabled: Boolean(qs?.enabled), startedAt: qs?.started_at ?? null },
    ...(error ? { pending: "Falta aplicar a migration 0073." } : {}),
  };
}

/** Botão "Testar conexão": o que o token da Meta consegue ver. */
export async function testConnection(): Promise<
  { label: string; ok: boolean; detail: string }[]
> {
  await requireActor("board:configure");
  return metaDiagnose();
}

/**
 * Atualiza a situação (aprovado, em análise, recusado) dos templates JÁ
 * registrados aqui. Não traz os outros templates da conta do parceiro: só
 * entra no sistema o que for registrado de propósito.
 */
export async function syncTemplates(): Promise<
  { ok: true; count: number } | { ok: false; error: string }
> {
  const actor = await requireActor("board:configure");
  const r = await listMetaTemplates();
  if (!r.ok) return r;
  const db = createAdminClient();
  const { data: mine } = await db
    .from("wa_template" as never)
    .select("id, name, language")
    .eq("organization_id", actor.organizationId as string);
  let count = 0;
  for (const t of (mine ?? []) as { id: string; name: string; language: string }[]) {
    const m = r.templates.find((x) => x.name === t.name && x.language === t.language);
    if (!m) continue;
    count++;
    await db
      .from("wa_template" as never)
      .update({
        meta_id: m.id,
        status: m.status,
        category: m.category,
        rejected_reason: m.rejected_reason ?? null,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", t.id);
  }
  return { ok: true, count };
}

/** De onde vem cada variável ({{1}}, {{2}}…) do template na hora do envio. */
export async function setTemplateVariables(
  templateId: string,
  variables: Source[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor("board:configure");
  const db = createAdminClient();
  const { data } = await db
    .from("wa_template" as never)
    .select("body")
    .eq("id", templateId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  const body = (data as { body: string } | null)?.body;
  if (body == null) return { ok: false, error: "Template não encontrado." };
  if (variables.length !== (countVars(body) ?? -1) || variables.some((v) => !SOURCES[v]))
    return { ok: false, error: "Escolha de onde vem cada variável." };
  const { error } = await db
    .from("wa_template" as never)
    .update({ variables, updated_at: new Date().toISOString() } as never)
    .eq("id", templateId);
  return error ? { ok: false, error: "Não foi possível salvar." } : { ok: true };
}

/** Fila de WhatsApp automático para a família (migration 0085). */
export async function setFamilyQueue(
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor("board:configure");
  const now = new Date().toISOString();
  const { error } = await createAdminClient()
    .from("enrollment_message_setting" as never)
    .upsert(
      {
        organization_id: actor.organizationId,
        enabled,
        // Ao ligar, só contam as etapas concluídas daqui em diante.
        ...(enabled ? { started_at: now } : {}),
        updated_at: now,
      } as never,
      { onConflict: "organization_id" },
    );
  return error
    ? { ok: false, error: "Não foi possível salvar (a migration 0085 foi aplicada?)." }
    : { ok: true };
}

/**
 * A conta do WhatsApp é de um parceiro: o token da escola envia pelo número, mas
 * não cria nem lê templates. O template é criado lá (pelo parceiro) e aqui só se
 * registra, com o mesmo nome e texto, já como aprovado.
 */
export async function createTemplate(input: {
  purpose: Purpose;
  name: string;
  category: "UTILITY" | "MARKETING";
  body: string;
  variables: Source[];
  buttonText: string;
  registerOnly?: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor("board:configure");
  const p = PURPOSES[input.purpose];
  if (!p) return { ok: false, error: "Escolha o envio." };
  const name = input.name.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,100}$/.test(name))
    return {
      ok: false,
      error:
        "Nome: só letras minúsculas, números e _ (ex.: ficha_matricula_2027).",
    };
  const body = input.body.trim();
  if (body.length < 10 || body.length > 1000)
    return {
      ok: false,
      error: "O texto precisa ter entre 10 e 1.000 caracteres.",
    };
  const n = countVars(body);
  if (n === null)
    return {
      ok: false,
      error: "As variáveis precisam estar em sequência: {{1}}, {{2}}, {{3}}…",
    };
  if (
    n !== input.variables.length ||
    input.variables.some((v) => !p.sources.includes(v))
  ) {
    return { ok: false, error: "Escolha de onde vem cada variável do texto." };
  }
  // Confirmação e lembrete do agendamento não têm botão.
  const buttonText = p.path ? input.buttonText.trim() : "";
  if (p.path && (!buttonText || buttonText.length > 25))
    return {
      ok: false,
      error: "O botão precisa de um texto de até 25 caracteres.",
    };

  if (input.registerOnly) {
    const { error } = await createAdminClient()
      .from("wa_template" as never)
      .upsert(
        {
          organization_id: actor.organizationId,
          name,
          language: "pt_BR",
          category: input.category,
          purpose: input.purpose,
          body,
          variables: input.variables,
          button_text: buttonText,
          meta_id: null,
          status: "APPROVED",
          created_by: actor.userId,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "organization_id,name,language" },
      );
    return error
      ? {
          ok: false,
          error: "Não foi possível guardar (a migration 0073 foi aplicada?).",
        }
      : { ok: true };
  }

  const r = await createMetaTemplate({
    name,
    language: "pt_BR",
    category: input.category,
    body,
    bodyExamples: input.variables.map((v) => SOURCES[v].example),
    buttonText,
    buttonBase: p.path ? `${appUrl()}/${p.path}` : "",
  });
  if (!r.ok) return { ok: false, error: `A Meta recusou: ${r.error}` };
  const { error } = await createAdminClient()
    .from("wa_template" as never)
    .upsert(
      {
        organization_id: actor.organizationId,
        name,
        language: "pt_BR",
        category: input.category,
        purpose: input.purpose,
        body,
        variables: input.variables,
        button_text: buttonText,
        meta_id: r.id,
        status: r.status,
        created_by: actor.userId,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "organization_id,name,language" },
    );
  return error
    ? {
        ok: false,
        error:
          "Enviado à Meta, mas não foi possível guardar aqui. Clique em Atualizar situação.",
      }
    : { ok: true };
}

/** Qual template cada envio usa (e de onde vem cada variável, para os que vieram da Meta). */
export async function setUse(
  purpose: Purpose,
  templateId: string | null,
  variables?: Source[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor("board:configure");
  if (!PURPOSES[purpose]) return { ok: false, error: "Envio inválido." };
  const db = createAdminClient();
  if (!templateId) {
    await db
      .from("wa_template_use" as never)
      .delete()
      .eq("organization_id", actor.organizationId as string)
      .eq("purpose", purpose);
    return { ok: true };
  }
  if (variables) {
    await db
      .from("wa_template" as never)
      .update({ variables, purpose } as never)
      .eq("id", templateId)
      .eq("organization_id", actor.organizationId as string);
  }
  const { error } = await db
    .from("wa_template_use" as never)
    .upsert(
      {
        organization_id: actor.organizationId,
        purpose,
        template_id: templateId,
      } as never,
      { onConflict: "organization_id,purpose" },
    );
  return error
    ? { ok: false, error: "Não foi possível salvar." }
    : { ok: true };
}

/** Envia o link da ficha à família pelo número oficial (Novos alunos → Matrículas). */
export async function sendEnrollmentLink(
  familyId: string,
  formId: "cadastro_matricula" | "ficha_estudante" = "cadastro_matricula",
): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  const { data: f } = await db
    .from("enrollment_family" as never)
    .select("id, token, data, expires_at")
    .eq("id", familyId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  const fam = f as {
    id: string;
    token: string;
    data: Record<string, unknown>;
    expires_at: string;
  } | null;
  if (!fam) return { ok: false, error: "Família não encontrada." };
  if (!(await linkValid(fam.id, fam.expires_at)))
    return {
      ok: false,
      error: "O link venceu. Renove o prazo antes de enviar.",
    };
  const phone = familyPhone(fam.data);
  if (!phone)
    return {
      ok: false,
      error:
        "A família ainda não tem celular na ficha (vem da anamnese ou do próprio cadastro).",
    };
  const { data: kid } = await db
    .from("enrollment_child" as never)
    .select("data")
    .eq("family_id", familyId)
    .order("position")
    .limit(1)
    .maybeSingle();
  const aluno = String(
    ((kid as { data?: Record<string, Record<string, unknown>> } | null)?.data
      ?.cadastro_matricula?.aluno_nome as string) ?? "",
  );
  const responsavel = String(
    fam.data?.contato_nome ?? fam.data?.mae_nome ?? fam.data?.pai_nome ?? "",
  );
  // Primeiro link: usa o template "Início da matrícula" se houver um escolhido.
  const { data: inicio } = await db
    .from("wa_template_use" as never)
    .select("purpose")
    .eq("organization_id", actor.organizationId as string)
    .eq("purpose", "matricula_inicio")
    .maybeSingle();
  return sendPurpose({
    organizationId: actor.organizationId as string,
    purpose:
      formId !== "cadastro_matricula"
        ? "ficha_estudante"
        : inicio
          ? "matricula_inicio"
          : "ficha_cadastro",
    phone,
    values: {
      responsavel: responsavel.split(" ")[0] ?? "",
      aluno: aluno.split(" ")[0] ?? "",
    },
    // A Ficha 2 é o mesmo link da família com /estudante no fim.
    buttonSuffix: `${fam.token}${FORM_PATH[formId] ?? ""}`,
    familyId,
    sentBy: actor.userId as string,
  });
}

/**
 * Apaga o template do sistema (e o tira dos envios que o usavam). Na Meta ele
 * continua existindo: a conta é do parceiro, apagar lá é pelo Gerenciador do WhatsApp.
 */
export async function deleteTemplate(templateId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor("board:configure");
  const { error } = await createAdminClient()
    .from("wa_template" as never)
    .delete()
    .eq("id", templateId)
    .eq("organization_id", actor.organizationId as string);
  return error ? { ok: false, error: "Não foi possível apagar." } : { ok: true };
}
