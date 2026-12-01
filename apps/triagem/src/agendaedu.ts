/**
 * Agenda Edu (API oficial). Credenciais de integração da escola, como segredos
 * do Worker: AGENDAEDU_CLIENT_ID, AGENDAEDU_CLIENT_SECRET e AGENDAEDU_SCHOOL_TOKEN.
 * O token de acesso (2 horas) é pedido a cada rodada; nada fica guardado.
 *
 * Primeira fase: descobrir o formato real (a documentação não mostra a data das
 * mensagens nem o corpo do webhook). O diagnóstico devolve só a ESTRUTURA (nomes
 * dos campos e tipos), sem nenhum valor: nada de nomes, telefones ou textos.
 */

export const AE_API = "https://api.agendaedu.com";

export interface AeEnv {
  AGENDAEDU_CLIENT_ID?: string;
  AGENDAEDU_CLIENT_SECRET?: string;
  AGENDAEDU_SCHOOL_TOKEN?: string;
}

export const aeConfigured = (env: AeEnv) => Boolean(env.AGENDAEDU_CLIENT_ID && env.AGENDAEDU_CLIENT_SECRET && env.AGENDAEDU_SCHOOL_TOKEN);

export async function aeToken(env: AeEnv, fetcher: typeof fetch = fetch): Promise<string | null> {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: env.AGENDAEDU_CLIENT_ID ?? "",
    client_secret: env.AGENDAEDU_CLIENT_SECRET ?? "",
  });
  const res = await fetcher(`${AE_API}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error("agendaedu token HTTP", res.status);
    return null;
  }
  const j = (await res.json()) as { access_token?: string };
  return j.access_token ?? null;
}

export async function aeGet(env: AeEnv, token: string, path: string, fetcher: typeof fetch = fetch): Promise<{ status: number; body: unknown }> {
  const res = await fetcher(`${AE_API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "x-school-token": env.AGENDAEDU_SCHOOL_TOKEN ?? "", Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

export async function aePost(env: AeEnv, token: string, path: string, payload: unknown, fetcher: typeof fetch = fetch): Promise<{ status: number; body: unknown }> {
  const res = await fetcher(`${AE_API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "x-school-token": env.AGENDAEDU_SCHOOL_TOKEN ?? "",
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

/**
 * Estrutura de um valor sem os dados: objetos viram {campo: tipo}, listas
 * mostram o primeiro item e o tamanho. Datas (ISO) aparecem como "data" e ids
 * numéricos como "número": nenhum texto, nome ou telefone sai daqui.
 */
export function shape(v: unknown, depth = 0): unknown {
  if (depth > 6) return "…";
  if (v === null) return "null";
  if (Array.isArray(v)) return v.length ? [`lista de ${v.length}`, shape(v[0], depth + 1)] : ["lista vazia"];
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = shape(x, depth + 1);
    return out;
  }
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}T/.test(v) ? "data" : /^\d+$/.test(v) ? "id (texto)" : `texto (${v.length})`;
  return typeof v === "number" ? "número" : typeof v;
}

/** Valores de "type"/"kind"/"status" ajudam a entender sem expor dados pessoais. */
function enums(v: unknown, acc: Record<string, Set<string>> = {}, depth = 0): Record<string, Set<string>> {
  if (depth > 6 || v === null || typeof v !== "object") return acc;
  if (Array.isArray(v)) {
    for (const x of v.slice(0, 50)) enums(x, acc, depth + 1);
    return acc;
  }
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (["type", "kind", "status", "approvalStatus", "answered", "role"].includes(k) && (typeof x === "string" || typeof x === "boolean")) {
      (acc[k] ??= new Set()).add(String(x));
    } else enums(x, acc, depth + 1);
  }
  return acc;
}

/** Diagnóstico: o que a API devolve nos recursos de mensagens, só a estrutura. */
export async function aeDiagnose(env: AeEnv, fetcher: typeof fetch = fetch): Promise<Record<string, unknown>> {
  if (!aeConfigured(env)) return { erro: "Faltam os segredos AGENDAEDU_CLIENT_ID, AGENDAEDU_CLIENT_SECRET e AGENDAEDU_SCHOOL_TOKEN." };
  const token = await aeToken(env, fetcher);
  if (!token) return { erro: "O Agenda Edu recusou as credenciais (client_id/client_secret)." };
  const out: Record<string, unknown> = {};
  const describe = (r: { status: number; body: unknown }) => {
    const e = enums(r.body);
    // Mensagens de erro da API são texto da própria API (sem dados de pessoas): mostradas inteiras.
    const errors = (r.body as { errors?: { detail?: string; title?: string }[] } | null)?.errors;
    return {
      status: r.status,
      estrutura: shape(r.body),
      valores: Object.fromEntries(Object.entries(e).map(([k, s]) => [k, [...s]])),
      ...(errors ? { erro_da_api: errors.map((x) => x.detail ?? x.title ?? "") } : {}),
    };
  };

  const channels = await aeGet(env, token, "/v2/channels?page[size]=50", fetcher);
  const list = ((channels.body as { data?: { id?: string; attributes?: { kind?: string } }[] } | null)?.data ?? []).filter((c) => c.id);
  out.canais_total = list.length;
  out.canais_por_tipo = list.reduce<Record<string, number>>((acc, c) => ((acc[c.attributes?.kind ?? "?"] = (acc[c.attributes?.kind ?? "?"] ?? 0) + 1), acc), {});

  // Procura, nos primeiros canais, uma conversa com mensagens (qualquer uma, respondida ou não).
  for (const c of list.slice(0, 12)) {
    const chats = await aeGet(env, token, `/v2/channels/${c.id}/chats?page[size]=3`, fetcher);
    const chat = (chats.body as { data?: { id?: string }[] } | null)?.data?.[0]?.id;
    if (!chat) continue;
    out.conversas = describe(chats);
    const msgs = await aeGet(env, token, `/v2/channels/${c.id}/chats/${chat}/messages?page[size]=5&include=sender`, fetcher);
    out.mensagens = describe(msgs);
    const one = (msgs.body as { data?: { id?: string }[] } | null)?.data?.[0]?.id;
    if (one) out.uma_mensagem = describe(await aeGet(env, token, `/v2/channels/${c.id}/chats/${chat}/messages/${one}`, fetcher));
    break;
  }
  if (!out.conversas) out.conversas = "nenhuma conversa nos 12 primeiros canais";
  out.atendimentos_sem_canal = describe(await aeGet(env, token, "/v2/tickets?page[size]=3", fetcher));
  return out;
}
