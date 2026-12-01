import "server-only";

/**
 * Cliente mínimo da API oficial do WhatsApp (Graph API da Meta). O token
 * (META_WA_TOKEN) é segredo do Worker; os IDs da conta e do número são
 * variáveis. Nenhum dado pessoal vai para o log.
 */

const cfg = () => ({
  token: process.env.META_WA_TOKEN ?? "",
  waba: process.env.META_WABA_ID ?? "",
  phoneId: process.env.META_PHONE_NUMBER_ID ?? "",
  version: process.env.META_GRAPH_VERSION || "v21.0",
});

export const metaConfigured = () => {
  const c = cfg();
  return Boolean(c.token && c.waba && c.phoneId);
};

type GraphError = { error?: { message?: string; error_user_msg?: string; code?: number } };

async function graph(path: string, init?: { method?: string; body?: unknown }): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const c = cfg();
  if (!c.token) return { ok: false, error: "Token da Meta não configurado (META_WA_TOKEN)." };
  try {
    const res = await fetch(`https://graph.facebook.com/${c.version}/${path}`, {
      method: init?.method ?? "GET",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as GraphError;
    if (!res.ok) {
      const msg = data.error?.error_user_msg || data.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: msg.slice(0, 300) };
    }
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : "falha de rede" };
  }
}

export interface MetaTemplate {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  rejected_reason?: string;
  components?: { type: string; text?: string; buttons?: { type: string; text?: string; url?: string }[] }[];
}

export async function listMetaTemplates(): Promise<{ ok: true; templates: MetaTemplate[] } | { ok: false; error: string }> {
  const r = await graph(`${cfg().waba}/message_templates?fields=id,name,status,category,language,rejected_reason,components&limit=200`);
  if (!r.ok) return r;
  return { ok: true, templates: ((r.data as { data?: MetaTemplate[] }).data ?? []) };
}

export async function createMetaTemplate(t: {
  name: string;
  language: string;
  category: string;
  body: string;
  bodyExamples: string[];
  buttonText: string;
  buttonBase: string;
}): Promise<{ ok: true; id: string; status: string } | { ok: false; error: string }> {
  const components: unknown[] = [
    { type: "BODY", text: t.body, ...(t.bodyExamples.length ? { example: { body_text: [t.bodyExamples] } } : {}) },
    {
      type: "BUTTONS",
      buttons: [{ type: "URL", text: t.buttonText, url: `${t.buttonBase}/{{1}}`, example: [`${t.buttonBase}/exemplo`] }],
    },
  ];
  const r = await graph(`${cfg().waba}/message_templates`, {
    method: "POST",
    body: { name: t.name, language: t.language, category: t.category, components },
  });
  if (!r.ok) return r;
  const d = r.data as { id?: string; status?: string };
  return { ok: true, id: d.id ?? "", status: d.status ?? "PENDING" };
}

/** Envia um template: variáveis do texto e o final do link do botão. */
export async function sendMetaTemplate(t: {
  to: string;
  name: string;
  language: string;
  bodyParams: string[];
  buttonSuffix: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const components: unknown[] = [];
  if (t.bodyParams.length) components.push({ type: "body", parameters: t.bodyParams.map((text) => ({ type: "text", text: text.slice(0, 1000) })) });
  components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: t.buttonSuffix }] });
  const r = await graph(`${cfg().phoneId}/messages`, {
    method: "POST",
    body: {
      messaging_product: "whatsapp",
      to: t.to.replace(/\D/g, ""),
      type: "template",
      template: { name: t.name, language: { code: t.language }, components },
    },
  });
  if (!r.ok) return r;
  const id = ((r.data as { messages?: { id?: string }[] }).messages ?? [])[0]?.id ?? "";
  return { ok: true, messageId: id };
}
