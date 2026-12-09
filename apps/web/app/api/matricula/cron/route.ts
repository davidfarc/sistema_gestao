import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import {
  cancelArchivedAppointments,
  runEnrollmentRetention,
} from "@/lib/enrollment/closing";
import { runFamilyMessages } from "@/lib/enrollment/family-messages";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Fila de WhatsApp da família (migration 0085), agendamentos de matrículas
 * arquivadas e retenção de 12 meses. Chamada pelo cron do Worker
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
    const messages = await runFamilyMessages();
    // Agendamentos de matrículas arquivadas e retenção de 12 meses (LGPD).
    const cancelled = await cancelArchivedAppointments().catch((e) => {
      console.error("Cancelar agendamentos de arquivadas falhou:", e);
      return 0;
    });
    const purged = await runEnrollmentRetention().catch((e) => {
      console.error("Retenção de matrículas falhou:", e);
      return 0;
    });
    return NextResponse.json({ ok: true, ...messages, cancelled, purged });
  } catch (e) {
    console.error("Fila de WhatsApp da família falhou:", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
