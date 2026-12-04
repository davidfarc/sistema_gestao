import { aeConfigured, aeGet, aeToken, type AeEnv } from "./agendaedu.ts";

/**
 * Leitura do Agenda Edu para a triagem (decisão do David, 02/12):
 *  - Ouvidoria: uma vez por hora, só no horário comercial (dia útil, 7h57 às
 *    16h57 em Recife), para avisar a direção (pedido do David, 01/12);
 *  - demais canais: uma varredura por dia útil, das 5h às 7h (Recife), aos
 *    poucos, para entrar no resumo das 7h30.
 * Só conversas SEM RESPOSTA (filtro da própria API). Cada rodada respeita o
 * limite de pedidos do Cloudflare: o ponto em que parou fica no banco.
 */

type Call = (fn: string, args: unknown) => Promise<unknown | null>;
interface Channel {
  id: string;
  name: string;
}
interface State {
  first_pass_done: boolean;
  sweep_id: string | null;
  sweep_day: string | null;
  cursor: number;
  channels: Channel[];
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const DONE = 9999;

export function recifeNow(now: Date): { day: string; hour: number; minute: number; weekday: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday ?? "");
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute), weekday: wd };
}

/**
 * Leitura de hora em hora no horário comercial: a última rodada de cada hora
 * (minuto 55 em diante), das 7h às 16h, em dia útil. Assim a primeira leitura
 * é às 7h55/7h57 e a última pouco antes das 17h.
 */
export const hourlyDue = (now: Date) => {
  const r = recifeNow(now);
  return r.weekday >= 1 && r.weekday <= 5 && r.hour >= 7 && r.hour < 17 && r.minute >= 55;
};

/**
 * Repescagem do resumo das 7h30: dia útil, das 7h35 às 11h59. Se a rodada das
 * 7h30 falhou ou não aconteceu, a rodada de 5 em 5 minutos manda o que faltou
 * (o banco não repete o resumo de quem já recebeu no dia).
 */
export const digestCatchUp = (now: Date) => {
  const r = recifeNow(now);
  return r.weekday >= 1 && r.weekday <= 5 && ((r.hour === 7 && r.minute >= 35) || (r.hour >= 8 && r.hour < 12));
};

/** Janela da varredura diária: dia útil, das 5h às 6h59 em Recife. */
export const inSweepWindow = (now: Date) => {
  const r = recifeNow(now);
  return r.weekday >= 1 && r.weekday <= 5 && r.hour >= 5 && r.hour < 7;
};

export async function aeSync(
  env: AeEnv,
  call: Call,
  now: Date = new Date(),
  fetcher: typeof fetch = fetch,
  budget = 40,
): Promise<{ ouvidoria: number; canais: number; gravadas: number }> {
  const out = { ouvidoria: 0, canais: 0, gravadas: 0 };
  if (!aeConfigured(env)) return out;
  const readOuvidoria = hourlyDue(now);
  if (!readOuvidoria && !inSweepWindow(now)) return out; // nada a fazer agora: nem pede o token
  let left = budget;
  const spend = () => left-- > 0;

  if (!spend()) return out;
  const token = await aeToken(env, fetcher);
  if (!token) return out;
  const get = (path: string) => (spend() ? aeGet(env, token, path, fetcher) : Promise.resolve(null));
  const rpc = (fn: string, args: unknown) => (spend() ? call(fn, args) : Promise.resolve(null));

  const state = ((await rpc("triage_ae_state_get", {})) ?? {}) as Partial<State>;
  let channels = (state.channels ?? []) as Channel[];
  const today = recifeNow(now).day;
  const sweeping = inSweepWindow(now);
  let sweepId = state.sweep_id ?? today;
  let cursor = state.cursor ?? 0;

  // Lista de canais: atualizada no começo de cada varredura (ou se ainda não existe).
  if (!channels.length || (sweeping && state.sweep_day !== today)) {
    const r = await get("/v2/channels?page[size]=100");
    const data = ((r?.body as { data?: { id?: string; attributes?: { name?: string } }[] } | null)?.data ?? []).filter((c) => c.id);
    if (data.length) channels = data.map((c) => ({ id: String(c.id), name: String(c.attributes?.name ?? "") }));
    if (sweeping && state.sweep_day !== today) {
      sweepId = today;
      cursor = 0;
      await rpc("triage_ae_state_set", { p_patch: { sweep_id: sweepId, sweep_day: today, cursor: 0, channels } });
    } else if (data.length) {
      await rpc("triage_ae_state_set", { p_patch: { channels } });
    }
  }

  /** Lê as conversas sem resposta de um canal; devolve false se faltou fôlego. */
  async function channel(ch: Channel, alert: boolean): Promise<boolean> {
    for (let page = 1; page <= 20; page++) {
      const r = await get(`/v2/channels/${ch.id}/chats?filter[answered]=false&page[size]=50&page[number]=${page}&include=studentProfile,mainUser`);
      if (!r) return false;
      const body = r.body as {
        data?: { id?: string; attributes?: { answered?: boolean; lastMessageId?: number | string | null }; relationships?: Record<string, { data?: { id?: string; type?: string } }> }[];
        included?: { id?: string; type?: string; attributes?: { name?: string } }[];
        meta?: { totalPages?: number };
      } | null;
      const chats = (body?.data ?? []).filter((c) => c.id);
      const names = new Map((body?.included ?? []).map((i) => [`${i.type}:${i.id}`, String(i.attributes?.name ?? "")]));
      if (chats.length) {
        const known = ((await rpc("triage_ae_known", { p_chat_ids: chats.map((c) => String(c.id)) })) ?? {}) as Record<string, string>;
        const unchanged: string[] = [];
        for (const c of chats) {
          const id = String(c.id);
          const last = c.attributes?.lastMessageId == null ? "" : String(c.attributes.lastMessageId);
          if (known[id] !== undefined && known[id] === last) {
            unchanged.push(id);
            continue;
          }
          const msgs = await get(`/v2/channels/${ch.id}/chats/${id}/messages?page[size]=30&include=sender`);
          if (!msgs) return false;
          const list = ((msgs.body as { data?: { id?: string; attributes?: { content?: string; attachment?: Record<string, unknown> }; relationships?: { sender?: { data?: { type?: string } } } }[] } | null)?.data ?? [])
            .filter((m) => m.id)
            .sort((a, b) => Number(a.id) - Number(b.id))
            .map((m) => {
              const text = String(m.attributes?.content ?? "").trim();
              const hasFile = !!m.attributes?.attachment && Object.keys(m.attributes.attachment).length > 0;
              return { id: String(m.id), from_family: m.relationships?.sender?.data?.type !== "schoolUser", kind: text ? "text" : hasFile ? "image" : "other", body: text.slice(0, 4000) };
            });
          const student = c.relationships?.studentProfile?.data;
          const guardian = c.relationships?.mainUser?.data;
          const saved = await rpc("triage_record_ae", {
            p_chat: {
              chat_id: id,
              channel: ch.name,
              answered: c.attributes?.answered === true,
              student_name: student ? (names.get(`${student.type}:${student.id}`) ?? "") : "",
              guardian_name: guardian ? (names.get(`${guardian.type}:${guardian.id}`) ?? "") : "",
              last_message_id: last,
              sweep_id: sweepId,
            },
            p_messages: list,
            p_alert: alert,
          });
          if (!saved) return false;
          out.gravadas++;
        }
        if (unchanged.length) await rpc("triage_ae_seen", { p_chat_ids: unchanged, p_sweep_id: sweepId });
      }
      if (page >= (body?.meta?.totalPages ?? 1)) return true;
    }
    return true;
  }

  // 1. Ouvidoria, de hora em hora no horário comercial: mensagem nova vira aviso
  //    para a direção (depois da primeira varredura completa, para não avisar o histórico).
  const ouvidoria = channels.find((c) => plain(c.name).includes("ouvidoria"));
  if (readOuvidoria && ouvidoria && (await channel(ouvidoria, state.first_pass_done === true))) out.ouvidoria = 1;

  // 2. Varredura diária dos outros canais, de onde parou.
  if (sweeping && cursor < DONE) {
    while (cursor < channels.length && left > 6) {
      const ch = channels[cursor]!;
      if (ch.id !== ouvidoria?.id && !(await channel(ch, false))) break;
      cursor++;
      out.canais++;
    }
    if (cursor >= channels.length) {
      await rpc("triage_ae_sweep_end", { p_sweep_id: sweepId });
      cursor = DONE;
    }
    await call("triage_ae_state_set", { p_patch: { cursor } });
  }
  return out;
}
