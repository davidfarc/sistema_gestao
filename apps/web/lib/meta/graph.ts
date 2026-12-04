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
    ...(t.buttonBase
      ? [
          {
            type: "BUTTONS",
            buttons: [{ type: "URL", text: t.buttonText, url: `${t.buttonBase}/{{1}}`, example: [`${t.buttonBase}/exemplo`] }],
          },
        ]
      : []),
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
}): Promise<{ ok: true; messageId: string; waId: string } | { ok: false; error: string }> {
  const components: unknown[] = [];
  if (t.bodyParams.length) components.push({ type: "body", parameters: t.bodyParams.map((text) => ({ type: "text", text: text.slice(0, 1000) })) });
  if (t.buttonSuffix)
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
  const d = r.data as { messages?: { id?: string }[]; contacts?: { wa_id?: string }[] };
  return { ok: true, messageId: d.messages?.[0]?.id ?? "", waId: d.contacts?.[0]?.wa_id ?? "" };
}

/**
 * Diagnóstico da conexão (botão "Testar conexão"): o que o token consegue ver.
 * Do token mostra só o tamanho e os 4 últimos caracteres, para conferir se é o novo.
 */
export async function metaDiagnose(): Promise<{ label: string; ok: boolean; detail: string }[]> {
  const c = cfg();
  const out: { label: string; ok: boolean; detail: string }[] = [];
  out.push({
    label: "Token no site",
    ok: Boolean(c.token),
    detail: c.token ? `${c.token.length} caracteres, termina em …${c.token.slice(-4)}` : "não configurado (META_WA_TOKEN)",
  });
  if (!c.token) return out;

  const dbg = await graph(`debug_token?input_token=${encodeURIComponent(c.token)}`);
  if (dbg.ok) {
    const d = (dbg.data as { data?: { is_valid?: boolean; type?: string; application?: string; expires_at?: number; scopes?: string[]; granular_scopes?: { scope: string; target_ids?: string[] }[] } }).data ?? {};
    out.push({ label: "Token válido", ok: d.is_valid === true, detail: `${d.is_valid ? "sim" : "não"} · tipo ${d.type ?? "?"} · app ${d.application ?? "?"} · ${d.expires_at ? "expira" : "não expira"}` });
    out.push({ label: "Permissões", ok: (d.scopes ?? []).includes("whatsapp_business_management"), detail: (d.scopes ?? []).join(", ") || "nenhuma" });
    const mgmt = (d.granular_scopes ?? []).find((g) => g.scope === "whatsapp_business_management");
    const targets = mgmt?.target_ids;
    for (const g of d.granular_scopes ?? []) {
      out.push({ label: `Alvos de ${g.scope}`, ok: true, detail: g.target_ids?.length ? g.target_ids.join(", ") : "sem lista (todos os concedidos)" });
    }
    out.push({
      label: "Contas que o token administra",
      ok: !targets || targets.includes(c.waba),
      detail: !mgmt ? "sem whatsapp_business_management" : targets?.length ? `${targets.join(", ")}${targets.includes(c.waba) ? "" : ` (a conta ${c.waba} NÃO está na lista)`}` : "todas as concedidas",
    });
  } else out.push({ label: "Token válido", ok: false, detail: dbg.error });

  // Quem o token é e quais contas WhatsApp ele enxerga (para achar o ID certo da conta).
  const me = await graph("me?fields=id,name");
  out.push({ label: "Usuário do sistema", ok: me.ok, detail: me.ok ? (() => { const m = me.data as { id?: string; name?: string }; return `${m.name ?? "?"} (${m.id ?? "?"})`; })() : me.error });
  const listAccounts = (data: unknown) =>
    ((data as { data?: { id: string; name?: string }[] }).data ?? []).map((a) => `${a.name ?? "?"} (${a.id})`).join(", ") || "nenhuma";
  const assigned = await graph("me/assigned_whatsapp_business_accounts?fields=id,name");
  out.push({ label: "Contas WhatsApp atribuídas ao usuário", ok: assigned.ok, detail: assigned.ok ? listAccounts(assigned.data) : assigned.error });
  const biz = await graph("me/businesses?fields=id,name");
  if (biz.ok) {
    for (const b of ((biz.data as { data?: { id: string; name?: string }[] }).data ?? []).slice(0, 3)) {
      for (const edge of ["owned_whatsapp_business_accounts", "client_whatsapp_business_accounts"]) {
        const r = await graph(`${b.id}/${edge}?fields=id,name`);
        out.push({
          label: `${b.name ?? b.id} · ${edge.startsWith("owned") ? "contas próprias" : "contas de clientes/parceiros"}`,
          ok: r.ok,
          detail: r.ok ? listAccounts(r.data) : r.error,
        });
      }
    }
  } // sem permissão de listar empresas: não faz falta, não aparece

  const wabaState = await graph(`${c.waba}?fields=account_review_status,business_verification_status`);
  if (wabaState.ok) {
    // A forma de pagamento não aparece por aqui (só para provedores da Meta): conferir no Gerenciador.
    const w = wabaState.data as { account_review_status?: string; business_verification_status?: string };
    out.push({
      label: "Situação da conta",
      ok: w.account_review_status === "APPROVED",
      detail: `revisão: ${w.account_review_status ?? "?"} · verificação da empresa: ${w.business_verification_status ?? "?"}`,
    });
  } else out.push({ label: "Situação da conta", ok: false, detail: wabaState.error });
  const phState = await graph(`${c.phoneId}?fields=status,account_mode,quality_rating,messaging_limit_tier,name_status,code_verification_status`);
  if (phState.ok) {
    const p = phState.data as Record<string, string | undefined>;
    out.push({
      label: "Situação do número",
      ok: p.status === "CONNECTED" && p.account_mode !== "SANDBOX",
      detail: `status: ${p.status ?? "?"} · modo: ${p.account_mode ?? "?"} · qualidade: ${p.quality_rating ?? "?"} · limite: ${p.messaging_limit_tier ?? "?"} · nome: ${p.name_status ?? "?"}`,
    });
  } else out.push({ label: "Situação do número", ok: false, detail: phState.error });

  const waba = await graph(`${c.waba}?fields=id,name,owner_business_info`);
  out.push({
    label: `Conta WhatsApp ${c.waba}`,
    ok: waba.ok,
    detail: waba.ok
      ? (() => {
          const w = waba.data as { name?: string; owner_business_info?: { name?: string; id?: string } };
          return `${w.name ?? "?"} · dona: ${w.owner_business_info?.name ?? "?"} (${w.owner_business_info?.id ?? "?"})`;
        })()
      : waba.error,
  });
  const tpl = await graph(`${c.waba}/message_templates?fields=name&limit=1`);
  out.push({ label: "Ler templates da conta", ok: tpl.ok, detail: tpl.ok ? "ok" : tpl.error });
  const nums = await graph(`${c.waba}/phone_numbers?fields=id,display_phone_number`);
  if (nums.ok) {
    const list = (nums.data as { data?: { id: string; display_phone_number?: string }[] }).data ?? [];
    out.push({
      label: "Números da conta",
      ok: list.some((n) => n.id === c.phoneId),
      detail: list.map((n) => `${n.display_phone_number ?? "?"} (${n.id})`).join(", ") || "nenhum",
    });
  } else out.push({ label: "Números da conta", ok: false, detail: nums.error });
  const ph = await graph(`${c.phoneId}?fields=display_phone_number,verified_name`);
  out.push({
    label: `Número ${c.phoneId}`,
    ok: ph.ok,
    detail: ph.ok ? (() => { const p = ph.data as { display_phone_number?: string; verified_name?: string }; return `${p.display_phone_number ?? "?"} · ${p.verified_name ?? "?"}`; })() : ph.error,
  });
  return out;
}
