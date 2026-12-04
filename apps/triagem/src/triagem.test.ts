import assert from "node:assert/strict";
import { test } from "node:test";

import { handleRequest, runTick, type Deps, type Env } from "./index.ts";
import { parseVilaEvent } from "./parse.ts";

const SECRET = "t".repeat(40);
const upsert = (key: Record<string, unknown> = {}, message: Record<string, unknown> = { conversation: "Bom dia" }, instance = "Gestão Vila-2") => ({
  event: "messages.upsert",
  instance,
  data: { key: { remoteJid: "558499998888@s.whatsapp.net", fromMe: false, id: "M1", ...key }, message, messageTimestamp: 1795700000 },
});
const post = (body: unknown, path = `/webhook/${SECRET}`) =>
  new Request(`https://triagem.exemplo${path}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

function deps() {
  const log: Record<string, unknown>[] = [];
  const d: Deps = { webhookSecret: SECRET, instance: "Gestão Vila-2", record: async (a) => (log.push(a), { ok: true }) };
  return { d, log };
}

test("lê as duas direções: família e resposta da equipe pelo celular", () => {
  const fam = parseVilaEvent(upsert())!;
  assert.equal(fam.fromFamily, true);
  assert.equal(fam.phone, "+558499998888");
  assert.equal(fam.at, new Date(1795700000 * 1000).toISOString());
  const team = parseVilaEvent(upsert({ fromMe: true, id: "M2" }, { conversation: "Vamos verificar" }))!;
  assert.equal(team.fromFamily, false);
});

test("ignora grupos, status, reações e figurinhas", () => {
  assert.equal(parseVilaEvent(upsert({ remoteJid: "120363@g.us" })), null);
  assert.equal(parseVilaEvent(upsert({ remoteJid: "status@broadcast" })), null);
  assert.equal(parseVilaEvent(upsert({}, { reactionMessage: { text: "👍" } })), null);
  assert.equal(parseVilaEvent(upsert({}, { stickerMessage: {} })), null);
  assert.equal(parseVilaEvent(upsert({}, { audioMessage: {} }))!.kind, "audio");
});

test("webhook: senha certa e só a instância da Vila; o Luix nunca entra", async () => {
  const a = deps();
  assert.equal((await handleRequest(post(upsert(), "/webhook/errada"), a.d)).status, 401);
  assert.equal(await (await handleRequest(post(upsert({}, undefined, "Eccoprime Zap")), a.d)).text(), "ignorado");
  assert.equal(a.log.length, 0);
  assert.equal(await (await handleRequest(post(upsert()), a.d)).text(), "ok");
  assert.equal(a.log.length, 1);
  assert.deepEqual(a.log[0]!.p_phones, ["+558499998888", "+5584999998888"]);
  assert.equal(a.log[0]!.p_from_family, true);
});

test("rodada: classifica o pendente, grava com a versão do prompt e roda o relógio", async () => {
  const calls: [string, any][] = [];
  const env = { OPENAI_API_KEY: "k", OPENAI_MODEL: "m" } as Env;
  const r = await runTick(
    env,
    async (fn, args) => {
      calls.push([fn, args]);
      if (fn === "triage_to_classify") return [{ episodio: "e1", upto: "2026-11-27T10:00:00Z", turnos: [] }];
      if (fn === "triage_tick") return 2;
      return { ok: true };
    },
    async () => ({ assunto: ["pedagogico"], acao: "pede_resposta", gravidade: "alta", risco_escalar: "medio", risco_integridade: "nenhum", queixa_formal: true, confianca: "alta", motivo_direcao: "x" }),
  );
  assert.deepEqual(r, { classificadas: 1, avisos: 2 });
  assert.deepEqual(calls.map((c) => c[0]), ["triage_to_classify", "triage_save", "triage_tick"]);
  assert.equal(calls[1]![1].p_version, "v3.3-wa");
});

test("áudio da família com o arquivo no webhook: grava e depois transcreve; o da equipe não", async () => {
  const fam = parseVilaEvent(upsert({}, { audioMessage: { mimetype: "audio/ogg; codecs=opus" }, base64: "AAAA" }))!;
  assert.deepEqual(fam.audio, { base64: "AAAA", mimetype: "audio/ogg; codecs=opus" });
  assert.equal(parseVilaEvent(upsert({ fromMe: true }, { audioMessage: {}, base64: "AAAA" }))!.audio, undefined);

  const a = deps();
  const heard: string[] = [];
  a.d.transcribe = async (id) => void heard.push(id);
  await handleRequest(post(upsert({}, { audioMessage: {}, base64: "AAAA" })), a.d);
  assert.equal(a.log.length, 1);
  assert.deepEqual(heard, ["M1"]);
});

test("Agenda Edu: o diagnóstico mostra só a estrutura, nunca os valores", async () => {
  const { shape } = await import("./agendaedu.ts");
  const out = JSON.stringify(shape({ data: [{ id: "944266", attributes: { content: "Meu filho está doente", createdAt: "2026-11-30T10:00:00-03:00", answered: false } }] }));
  assert.ok(!out.includes("doente"));
  assert.ok(out.includes('"createdAt":"data"'));
  assert.ok(out.includes('"content":"texto (21)"'));
});

test("rotas do Agenda Edu exigem a senha", async () => {
  const mod = await import("./index.ts");
  const env = { WEBHOOK_SECRET: "t".repeat(40) } as Env;
  const res = await mod.default.fetch(new Request("https://x/agendaedu/errada/diagnostico"), env, { waitUntil() {} });
  assert.equal(res.status, 401);
  const ok = await mod.default.fetch(new Request(`https://x/agendaedu/${"t".repeat(40)}/diagnostico`), env, { waitUntil() {} });
  assert.match(await ok.text(), /Faltam os segredos/);
});

test("Agenda Edu: Ouvidoria de hora em hora no horário comercial; varredura dos outros canais só das 5h às 7h", async () => {
  const { aeSync, inSweepWindow, hourlyDue, digestCatchUp } = await import("./aesync.ts");
  // Repescagem do resumo: dia útil, 7h35 às 11h59 em Recife.
  assert.equal(digestCatchUp(new Date("2026-12-04T10:30:00Z")), false); // 7h30 (a rodada própria)
  assert.equal(digestCatchUp(new Date("2026-12-04T10:35:00Z")), true);
  assert.equal(digestCatchUp(new Date("2026-12-04T14:55:00Z")), true);
  assert.equal(digestCatchUp(new Date("2026-12-04T15:00:00Z")), false); // meio-dia
  assert.equal(digestCatchUp(new Date("2026-12-05T11:00:00Z")), false); // sábado
  const env = { AGENDAEDU_CLIENT_ID: "i", AGENDAEDU_CLIENT_SECRET: "s", AGENDAEDU_SCHOOL_TOKEN: "t" };
  const fake = (async (url: string) => {
    const u = String(url);
    const j = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes("/oauth/")) return j({ access_token: "tok" });
    if (u.endsWith("/v2/channels?page[size]=100")) return j({ data: [{ id: "1", attributes: { name: "Ouvidoria" } }, { id: "2", attributes: { name: "Coord. Fund I" } }] });
    if (u.includes("/chats?")) {
      const ch = u.match(/channels\/(\d+)/)![1];
      return j({
        data: [{ id: `c${ch}`, attributes: { answered: false, lastMessageId: 7 }, relationships: { studentProfile: { data: { id: "9", type: "studentProfile" } } } }],
        included: [{ id: "9", type: "studentProfile", attributes: { name: "Ana" } }],
        meta: { totalPages: 1 },
      });
    }
    if (u.includes("/messages")) return j({ data: [{ id: "7", attributes: { content: "Bom dia" }, relationships: { sender: { data: { type: "responsibleProfile" } } } }, { id: "5", attributes: { content: "Oi" }, relationships: { sender: { data: { type: "schoolUser" } } } }] });
    return j({});
  }) as unknown as typeof fetch;

  const calls: [string, any][] = [];
  const call = async (fn: string, args: any) => {
    calls.push([fn, args]);
    if (fn === "triage_ae_state_get") return { first_pass_done: true, channels: [], cursor: 0 };
    if (fn === "triage_ae_known") return {};
    return { ok: true };
  };
  // 10h de uma terça em Recife: fora da leitura de hora em hora, não faz nada.
  assert.deepEqual(await aeSync(env, call, new Date("2026-12-01T13:00:00Z"), fake), { ouvidoria: 0, canais: 0, gravadas: 0 });
  assert.equal(calls.length, 0);
  // Fora do horário comercial (17h57, sábado) também não.
  assert.equal(hourlyDue(new Date("2026-12-01T20:57:00Z")), false);
  assert.equal(hourlyDue(new Date("2026-12-05T13:57:00Z")), false);
  // 10h57 de uma terça em Recife: só a Ouvidoria.
  const midday = new Date("2026-12-01T13:57:00Z");
  assert.equal(hourlyDue(midday), true);
  assert.equal(inSweepWindow(midday), false);
  const r1 = await aeSync(env, call, midday, fake);
  assert.deepEqual(r1, { ouvidoria: 1, canais: 0, gravadas: 1 });
  const rec = calls.find((c) => c[0] === "triage_record_ae")![1];
  assert.equal(rec.p_chat.channel, "Ouvidoria");
  assert.equal(rec.p_chat.student_name, "Ana");
  assert.equal(rec.p_alert, true);
  assert.deepEqual(rec.p_messages.map((m: any) => [m.id, m.from_family]), [["5", false], ["7", true]]);

  // 6h de uma quarta em Recife (9h UTC): varre os outros canais e fecha a varredura.
  calls.length = 0;
  const early = new Date("2026-12-02T09:00:00Z");
  assert.equal(inSweepWindow(early), true);
  const r2 = await aeSync(env, call, early, fake);
  assert.equal(r2.canais, 2);
  assert.ok(calls.some((c) => c[0] === "triage_ae_sweep_end"));
});
