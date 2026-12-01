import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Pausa automática dos cronômetros no fim do expediente (migration 0070).
 * Chamada pelo cron do Worker (worker.ts) a cada 5 minutos, com o CRON_SECRET.
 */
function authorized(request: Request): boolean {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (secret.length < 16 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const { data, error } = await createAdminClient().rpc("time_auto_pause" as never);
  if (error) {
    // Antes da migration 0070 a função não existe: não é erro do cron.
    return NextResponse.json({ ok: false, error: error.message.includes("time_auto_pause") ? "migration 0070 pendente" : "falha" });
  }
  return NextResponse.json({ ok: true, pausados: data ?? 0 });
}
