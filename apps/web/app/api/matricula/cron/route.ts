import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { runFamilyMessages } from "@/lib/enrollment/family-messages";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Fila de WhatsApp da família (migration 0085). Chamada pelo cron do Worker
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
    return NextResponse.json({ ok: true, ...(await runFamilyMessages()) });
  } catch (e) {
    console.error("Fila de WhatsApp da família falhou:", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
