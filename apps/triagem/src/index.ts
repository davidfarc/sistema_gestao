import { phoneVariants } from "../../../packages/core/src/phone.ts";

import { aeDiagnose, shape, type AeEnv } from "./agendaedu.ts";
import { aeSync, digestCatchUp, hourlyDue, recifeNow } from "./aesync.ts";
import { classify } from "./classify.ts";
import { parseVilaEvent } from "./parse.ts";
import { transcribe } from "./transcribe.ts";
import { PROMPT_VERSION } from "./prompt.ts";

/**
 * Triagem das mensagens das famílias (SPEC-FASE2 §F). SÓ LÊ: recebe o webhook
 * da instância "Gestão Vila-2" e grava; a cada 5 minutos classifica e roda o
 * relógio das 4 horas úteis; às 7h30 dos dias úteis manda os resumos. Os avisos
 * entram na fila do Luix, que os entrega pelo número dele.
 */
export interface Env extends AeEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  WEBHOOK_SECRET: string;
  EVOLUTION_INSTANCE: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL: string;
  OPENAI_TRANSCRIBE_MODEL?: string;
}

export interface Deps {
  webhookSecret: string;
  instance: string;
  record(args: Record<string, unknown>): Promise<unknown>;
  /** Transcreve o áudio da família e grava o texto (ausente = sem chave). */
  transcribe?(providerId: string, audio: { base64: string; mimetype: string }): Promise<void>;
  /** Trabalho depois da resposta ao webhook. */
  defer?(work: Promise<unknown>): void;
}

const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function handleRequest(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/robots.txt") return text("User-agent: *\nDisallow: /\n");
  if (request.method === "GET" && url.pathname === "/") return text("ok");
  const m = /^\/webhook(?:\/([^/]+))?\/?$/.exec(url.pathname);
  if (!m || request.method !== "POST") return text("não encontrado", 404);
  const given = m[1] ? decodeURIComponent(m[1]) : (request.headers.get("x-webhook-secret") ?? "");
  if (!deps.webhookSecret || deps.webhookSecret.length < 24 || !safeEqual(given, deps.webhookSecret)) {
    console.log(`webhook recusado: senha ${given ? `diferente (${given.length} caracteres)` : "ausente"}`);
    return text("não autorizado", 401);
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return text("corpo inválido", 400);
  }
  // Só a instância da Gestão de Vila. O número do Luix nunca entra aqui.
  const from = (payload as { instance?: unknown } | null)?.instance;
  if (typeof from !== "string" || from.trim().toLowerCase() !== deps.instance.trim().toLowerCase()) {
    console.log("aviso de outra instância ignorado");
    return text("ignorado");
  }
  const ev = parseVilaEvent(payload);
  if (!ev) return text("ignorado");
  const saved = await deps.record({
    p_source: "whatsapp_vila",
    p_phone: ev.phone,
    p_phones: phoneVariants(ev.phone),
    p_provider_id: ev.providerId,
    p_from_family: ev.fromFamily,
    p_kind: ev.kind,
    p_body: ev.text,
    p_at: ev.at,
  });
  if (!saved) return text("indisponível", 503);
  console.log(`entrada: ${ev.fromFamily ? "família" : "equipe"}, ${ev.kind}`);
  // O áudio vira texto depois da resposta: a Evolution não espera a OpenAI.
  if (ev.audio && deps.transcribe) {
    const work = deps.transcribe(ev.providerId, ev.audio).catch(() => {});
    if (deps.defer) deps.defer(work);
    else await work;
  }
  return text("ok");
}

async function rpc(env: Env, fn: string, args: unknown): Promise<unknown | null> {
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.error(fn, "HTTP", res.status, (await res.text()).slice(0, 300));
      return null;
    }
    const body = await res.text();
    return body ? (JSON.parse(body) as unknown) : true;
  } catch (e) {
    console.error(fn, e instanceof Error ? e.name : "erro");
    return null;
  }
}

/** Uma rodada: classifica o que tem mensagem nova e roda o relógio. */
export async function runTick(
  env: Env,
  call: (fn: string, args: unknown) => Promise<unknown | null> = (fn, a) => rpc(env, fn, a),
  classifier: typeof classify = classify,
): Promise<{ classificadas: number; avisos: number }> {
  let classificadas = 0;
  if (env.OPENAI_API_KEY) {
    const pending = ((await call("triage_to_classify", { p_limit: 8 })) ?? []) as { episodio: string; upto: string; canal?: unknown; turma?: unknown; turnos?: unknown }[];
    for (const ep of Array.isArray(pending) ? pending : []) {
      const label = await classifier(env.OPENAI_API_KEY, env.OPENAI_MODEL, ep);
      if (!label) continue;
      const saved = await call("triage_save", {
        p_episode: ep.episodio,
        p_upto: ep.upto,
        p_label: label,
        p_model: env.OPENAI_MODEL,
        p_version: PROMPT_VERSION,
      });
      if (saved) classificadas++;
    }
  } else console.error("triagem: OPENAI_API_KEY ausente; nada classificado");
  const avisos = Number(await call("triage_tick", {})) || 0;
  return { classificadas, avisos };
}

/**
 * Rotas do Agenda Edu, todas atrás da mesma senha do webhook:
 *   GET  /agendaedu/<senha>/diagnostico      estrutura dos dados (sem valores)
 *   POST /agendaedu/<senha>                  avisos do Agenda Edu (não cadastrado: só a estrutura no log)
 *
 * Decisão do David (02/12): o Agenda Edu NÃO tem aviso em tempo real. A leitura
 * é feita antes do resumo matinal e entra só no resumo das 7h30.
 */
async function agendaEdu(request: Request, env: Env, url: URL): Promise<Response | null> {
  const m = /^\/agendaedu\/([^/]+)(?:\/(diagnostico))?\/?$/.exec(url.pathname);
  if (!m) return null;
  const secret = env.WEBHOOK_SECRET ?? "";
  if (secret.length < 24 || !safeEqual(decodeURIComponent(m[1] ?? ""), secret)) return text("não autorizado", 401);
  const json = (v: unknown, status = 200) =>
    new Response(JSON.stringify(v, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

  if (request.method === "GET" && m[2] === "diagnostico") return json(await aeDiagnose(env));

  if (request.method === "POST" && !m[2]) {
    let payload: unknown = null;
    try {
      payload = await request.json();
    } catch {
      return text("corpo inválido", 400);
    }
    // Fase de descoberta: registra só a estrutura do aviso, para montar a leitura.
    console.log("agendaedu aviso:", JSON.stringify(shape(payload)).slice(0, 3000));
    return text("ok");
  }
  return text("não encontrado", 404);
}

/** Resumos do dia (idempotente: o banco marca quem já recebeu). */
async function sendDigests(env: Env, catchUp = false): Promise<void> {
  const monday = new Date().getUTCDay() === 1;
  const daily = await rpc(env, "triage_digests", { p_weekly: false });
  if (daily === null) console.error("resumos: triage_digests falhou");
  // O que já foi no resumo não se repete no aviso de hora em hora.
  if (Number(daily)) await rpc(env, "triage_coord_alerts", { p_send: false });
  const weekly = monday ? await rpc(env, "triage_digests", { p_weekly: true }) : 0;
  if (!catchUp || Number(daily) || Number(weekly))
    console.log(`resumos${catchUp ? " (repescagem)" : ""}: diário ${String(daily)}, pendências de segunda ${String(weekly)}`);
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const ae = await agendaEdu(request, env, new URL(request.url));
    if (ae) return ae;
    const key = env.OPENAI_API_KEY;
    return handleRequest(request, {
      webhookSecret: env.WEBHOOK_SECRET ?? "",
      instance: env.EVOLUTION_INSTANCE,
      record: (args) => rpc(env, "triage_record", args),
      defer: (work) => ctx.waitUntil(work),
      transcribe: key
        ? async (providerId, audio) => {
            const heard = await transcribe(key, env.OPENAI_TRANSCRIBE_MODEL || "gpt-transcribe", audio);
            if (!heard) return;
            const ok = await rpc(env, "triage_set_transcript", { p_provider_id: providerId, p_text: heard });
            console.log(ok ? "áudio transcrito" : "transcrição não gravada (migration 0068 aplicada?)");
          }
        : undefined,
    });
  },

  async scheduled(event: { cron?: string }, env: Env): Promise<void> {
    if (event.cron === "30 10 * * MON-FRI") {
      // 7h30 em São Paulo: resumo diário e, na segunda, também as pendências ainda sem resposta (direção).
      // No Cloudflare, "1-5" no dia da semana é domingo a quinta (1 = domingo): por isso
      // o cron usa nomes, e a data de Recife confere de novo que é dia útil.
      const wd = recifeNow(new Date()).weekday;
      if (wd >= 1 && wd <= 5) await sendDigests(env);
      return;
    }
    if (event.cron === "2-59/5 * * * *") {
      // Agenda Edu numa rodada separada: cada rodada tem o seu limite de pedidos.
      const ae = await aeSync(env, (fn, a) => rpc(env, fn, a));
      if (ae.gravadas || ae.canais) console.log(`agenda edu: ${ae.gravadas} conversa(s) gravada(s), ${ae.canais} canal(is) varrido(s)`);
      return;
    }
    // Se a rodada das 7h30 falhou, manda o que faltou (até o meio-dia).
    if (digestCatchUp(new Date())) await sendDigests(env, true);
    const r = await runTick(env);
    if (r.classificadas || r.avisos) console.log(`triagem: ${r.classificadas} classificada(s), ${r.avisos} aviso(s) pelo relógio`);
    // De hora em hora, no horário comercial: P0 e P1 novos para a coordenação, numa mensagem só.
    if (hourlyDue(new Date())) {
      const n = await rpc(env, "triage_coord_alerts", { p_send: true });
      if (Number(n)) console.log(`triagem: ${String(n)} aviso(s) de hora em hora para a coordenação`);
    }
  },
};
