import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { runPresenceSync } from "@/lib/salas/presencaSync";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Presença pela catraca (migration 0095): chamada pelo cron do Worker
 * (worker.ts) a cada 5 minutos, com o CRON_SECRET.
 */
function authorized(request: Request): boolean {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (secret.length < 16 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await runPresenceSync()) });
  } catch (e) {
    console.error("Presença pela catraca falhou:", e);
    return NextResponse.json({ error: "falhou" }, { status: 500 });
  }
}
