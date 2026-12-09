import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { cancelFutureAppointments, purgeChild } from "./purge";

/** Meses que uma matrícula arquivada e não concluída fica guardada (LGPD). */
export const RETENTION_MONTHS = 12;

/**
 * Matrícula arquivada: cancela a anamnese e a devolutiva futuras, sem e-mail
 * para a família (o horário volta a ficar livre). Roda a cada 5 minutos; olha
 * só os arquivamentos dos últimos 60 dias.
 */
export async function cancelArchivedAppointments(
  now = new Date(),
): Promise<number> {
  const since = new Date(now.getTime() - 60 * 86_400_000).toISOString();
  const { data, error } = await createAdminClient()
    .from("enrollment_process" as never)
    .select("appointment_id, devolutiva_appointment_id")
    .gte("archived_at", since)
    .or("appointment_id.not.is.null,devolutiva_appointment_id.not.is.null");
  if (error || !data?.length) return 0;
  const ids = (
    data as {
      appointment_id: string | null;
      devolutiva_appointment_id: string | null;
    }[]
  ).flatMap((r) => [r.appointment_id, r.devolutiva_appointment_id]);
  return cancelFutureAppointments(ids, "Matrícula arquivada", now);
}

/**
 * Retenção (LGPD): matrículas arquivadas há mais de 12 meses que nunca
 * chegaram a "concluido" são apagadas, com documentos, e a pasta do Drive vai
 * para a lixeira. Roda uma vez por dia (às 3h de Recife).
 */
export async function runEnrollmentRetention(
  now = new Date(),
): Promise<number> {
  if (now.getUTCHours() !== 6 || now.getUTCMinutes() >= 5) return 0;
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - RETENTION_MONTHS);
  const db = createAdminClient();
  const { data, error } = await db
    .from("enrollment_process" as never)
    .select("child_id, organization_id")
    .lt("archived_at", limit.toISOString())
    .neq("stage", "concluido")
    .limit(50);
  if (error || !data?.length) return 0;
  let n = 0;
  for (const r of data as { child_id: string; organization_id: string }[]) {
    const res = await purgeChild(db, r.child_id, r.organization_id, {
      full: true,
    });
    if (res.ok) n++;
  }
  // Só a contagem: nenhum dado pessoal no log.
  console.info(`matrícula: retenção apagou ${n} matrícula(s) arquivada(s).`);
  return n;
}
