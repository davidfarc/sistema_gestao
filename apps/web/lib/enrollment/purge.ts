import "server-only";

import { cancelAppointment } from "@/lib/anamnese/booking";
import { prisma } from "@/lib/anamnese/db";
import { driveConfigured, trashFile } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;
type Json = Record<string, unknown>;

/** Caminhos no bucket "enrollment-docs" guardados nas respostas ("família/uuid.ext|nome"). */
function storedPaths(data: unknown, familyId: string): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      const path = v.split("|")[0] ?? "";
      if (path.startsWith(`${familyId}/`)) out.push(path);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v as Json).forEach(walk);
  };
  walk(data);
  return out;
}

/** Cancela, sem avisar a família, os agendamentos futuros ainda confirmados. */
export async function cancelFutureAppointments(
  ids: (string | null | undefined)[],
  reason: string,
  now = new Date(),
): Promise<number> {
  const list = ids.filter((x): x is string => Boolean(x));
  if (!list.length) return 0;
  const future = await prisma.appointment.findMany({
    where: { id: { in: list }, status: "CONFIRMED", startsAt: { gt: now } },
    select: { id: true },
  });
  let n = 0;
  for (const a of future) {
    try {
      await cancelAppointment({ appointmentId: a.id, reason, notify: false });
      n++;
    } catch (e) {
      console.error("matrícula: não cancelou o agendamento", a.id, e);
    }
  }
  return n;
}

/**
 * Apaga a matrícula de um aluno: a criança (com processo, negociação e
 * mensagens, que caem junto), o card e a família, se não tiver outro filho.
 * Com `full`, também cancela agendamentos futuros, apaga os documentos
 * enviados e manda a pasta do Drive para a lixeira (retenção de 12 meses).
 */
export async function purgeChild(
  db: Db,
  childId: string,
  organizationId: string,
  opts: { full: boolean },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: kid } = await db
    .from("enrollment_child" as never)
    .select(
      "id, family_id, data, enrollment_family(data), enrollment_process(card_id, drive_folder_id, appointment_id, devolutiva_appointment_id)",
    )
    .eq("id", childId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  type Proc = {
    card_id: string | null;
    drive_folder_id: string;
    appointment_id: string | null;
    devolutiva_appointment_id: string | null;
  };
  const k = kid as {
    id: string;
    family_id: string;
    data: Json;
    enrollment_family: { data: Json } | null;
    enrollment_process: Proc | Proc[] | null;
  } | null;
  if (!k) return { ok: false, error: "Matrícula não encontrada." };
  const proc = Array.isArray(k.enrollment_process)
    ? k.enrollment_process[0]
    : k.enrollment_process;

  if (opts.full && proc)
    await cancelFutureAppointments(
      [proc.appointment_id, proc.devolutiva_appointment_id],
      "Matrícula encerrada (retenção de dados)",
    );

  const { count: siblings } = await db
    .from("enrollment_child" as never)
    .select("id", { count: "exact", head: true })
    .eq("family_id", k.family_id)
    .neq("id", k.id);
  const files = opts.full
    ? storedPaths(
        siblings ? k.data : [k.data, k.enrollment_family?.data],
        k.family_id,
      )
    : [];

  const { error } = await db
    .from("enrollment_child" as never)
    .delete()
    .eq("id", k.id);
  if (error) return { ok: false, error: "Não foi possível excluir." };
  if (proc?.card_id) {
    const { error: cardErr } = await db
      .from("card")
      .delete()
      .eq("id", proc.card_id);
    // Card com histórico preso a outras tabelas: some do quadro, arquivado.
    if (cardErr)
      await db
        .from("card")
        .update({ archived_at: new Date().toISOString() } as never)
        .eq("id", proc.card_id);
  }
  if (!siblings)
    await db
      .from("enrollment_family" as never)
      .delete()
      .eq("id", k.family_id);

  if (files.length)
    await db.storage
      .from("enrollment-docs")
      .remove(files)
      .catch(() => undefined);
  if (opts.full && proc?.drive_folder_id && driveConfigured())
    await trashFile(proc.drive_folder_id).catch((e) =>
      console.error("matrícula: pasta do Drive não foi para a lixeira", e),
    );
  return { ok: true };
}
