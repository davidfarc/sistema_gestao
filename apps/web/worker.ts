// Entrada do Worker no Cloudflare: o app Next (gerado pelo OpenNext) mais a
// rotina agendada da central de anamneses ("Novos alunos").
//
// O cron (wrangler.jsonc → triggers.crons) chama, a cada 5 minutos, a mesma
// rota que o Render chamava: lembretes, fila de e-mails, sincronização com o
// Google Agenda e limpeza LGPD. A chamada é interna (não sai para a rede) e
// se autentica com o CRON_SECRET.

// Gerado no build pelo `opennextjs-cloudflare build` (arquivo fora do tsconfig do Next).
import { default as app } from "./.open-next/worker.js";

type Env = { APP_URL?: string; CRON_SECRET?: string };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

export default {
  fetch: app.fetch,

  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    if (!env.CRON_SECRET) {
      console.warn("Rotina de Novos alunos ignorada: CRON_SECRET não configurado.");
      return;
    }
    const base = env.APP_URL ?? "https://gestao.eccoprime.com.br";
    const auth = { Authorization: `Bearer ${env.CRON_SECRET.trim()}` };
    const req = new Request(`${base}/api/anamnese/cron/process`, { method: "POST", headers: auth });
    ctx.waitUntil(
      app.fetch(req, env, ctx).then(async (res: Response) => {
        if (!res.ok) console.error("Rotina de Novos alunos falhou:", res.status, await res.text());
      }),
    );
    // WhatsApp automático para a família (fila da matrícula, migration 0085).
    const family = new Request(`${base}/api/matricula/cron`, { method: "POST", headers: auth });
    ctx.waitUntil(
      app.fetch(family, env, ctx).then(async (res: Response) => {
        if (!res.ok) console.error("Fila de WhatsApp da família falhou:", res.status);
      }),
    );
    // Presença pela catraca (ActiveSoft → Busca Ativa, migration 0095).
    const presence = new Request(`${base}/api/salas/presenca/cron`, { method: "POST", headers: auth });
    ctx.waitUntil(
      app.fetch(presence, env, ctx).then(async (res: Response) => {
        if (!res.ok) console.error("Presença pela catraca falhou:", res.status);
      }),
    );
    // Cronômetros esquecidos ligados: pausa no fim do expediente (migration 0070).
    const pause = new Request(`${base}/api/time/auto-pause`, { method: "POST", headers: auth });
    ctx.waitUntil(
      app.fetch(pause, env, ctx).then(async (res: Response) => {
        if (!res.ok) console.error("Pausa automática dos cronômetros falhou:", res.status);
      }),
    );
  },
};
