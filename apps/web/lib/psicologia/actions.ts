"use server";

import { revalidatePath } from "next/cache";

import { provisionAndGetActor } from "@/lib/actor";
import { todayISO } from "@/lib/salas/logic";
import { createAdminClient } from "@/lib/supabase/admin";

import { CHANNELS, GOAL } from "./busca";

/**
 * Busca ativa da psicologia (migration 0094). Dados sensíveis: só quem tem o
 * acesso "psicologia" (papel ou Usuários → Acessos), e só da própria escola.
 * As tabelas não têm leitura pela sessão; tudo passa por aqui.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function psi() {
  const actor = await provisionAndGetActor();
  if (!actor?.isInternal || !actor.permissions.has("psicologia:access")) return null;
  return { userId: actor.userId as string, org: actor.organizationId as string };
}

const NO_ACCESS = { ok: false as const, error: "Sem acesso à busca ativa da psicologia." };
const missingTable = (msg: string) =>
  /psy_busca|relation .* does not exist/i.test(msg) ? "Falta aplicar a migration 0094." : "Não foi possível salvar.";

export interface StudentOption {
  id: string;
  name: string;
  room: string;
}

export interface BuscaContact {
  id: string;
  date: string;
  channel: string;
  withWhom: string;
  reached: boolean;
  note: string;
  by: string;
}

export interface BuscaView {
  id: string;
  studentId: string;
  studentName: string;
  roomName: string;
  startedAt: string;
  startedBy: string;
  closedAt: string | null;
  closedBy: string;
  closeReason: string | null;
  contacts: BuscaContact[];
}

/** Alunos ativos da Gestão de Vila (só nome e turma), para iniciar uma busca. */
export async function psiStudents(): Promise<StudentOption[]> {
  const me = await psi();
  if (!me) return [];
  const { data } = await createAdminClient()
    .from("sala_state")
    .select("state")
    .eq("organization_id", me.org)
    .maybeSingle();
  const state = (data?.state ?? {}) as Record<string, unknown>;
  const asArray = (v: unknown): Record<string, unknown>[] =>
    Array.isArray(v) ? v.filter(Boolean) : v && typeof v === "object" ? Object.values(v as object).filter(Boolean) : [];
  const rooms = new Map(asArray(state.rooms).map((r) => [String(r.id).trim(), String(r.name ?? "")]));
  return asArray(state.students)
    .filter((s) => s.left !== true && s.pending !== true && String(s.name ?? "").trim())
    .map((s) => ({
      id: String(s.id).trim(),
      name: String(s.name).trim(),
      room: rooms.get(String(s.roomId ?? "").trim()) ?? "",
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Buscas abertas e as encerradas nos últimos 60 dias, com os contatos. */
export async function psiBuscas(): Promise<Result<{ buscas: BuscaView[] }>> {
  const me = await psi();
  if (!me) return NO_ACCESS;
  const db = createAdminClient();
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data, error } = await db
    .from("psy_busca")
    .select(
      "id, student_id, student_name, room_name, started_at, started_by, closed_at, closed_by, close_reason, psy_busca_contato(id, contact_date, channel, with_whom, reached, note, created_by)",
    )
    .eq("organization_id", me.org)
    .or(`closed_at.is.null,closed_at.gte.${since}`)
    .order("started_at", { ascending: false });
  if (error) return { ok: false, error: missingTable(error.message) };
  type Row = {
    id: string;
    student_id: string;
    student_name: string;
    room_name: string;
    started_at: string;
    started_by: string | null;
    closed_at: string | null;
    closed_by: string | null;
    close_reason: string | null;
    psy_busca_contato: {
      id: string;
      contact_date: string;
      channel: string;
      with_whom: string;
      reached: boolean;
      note: string;
      created_by: string | null;
    }[];
  };
  const rows = (data ?? []) as Row[];
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.started_by) ids.add(r.started_by);
    if (r.closed_by) ids.add(r.closed_by);
    for (const c of r.psy_busca_contato) if (c.created_by) ids.add(c.created_by);
  }
  const { data: users } = ids.size
    ? await db.from("app_user").select("id, name, email").in("id", [...ids])
    : { data: [] };
  const nameOf = new Map(
    (users ?? []).map((u) => [u.id as string, (u.name as string) || String(u.email).split("@")[0]]),
  );
  const who = (id: string | null) => (id ? (nameOf.get(id) ?? "") : "");
  return {
    ok: true,
    buscas: rows.map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentName: r.student_name,
      roomName: r.room_name,
      startedAt: r.started_at,
      startedBy: who(r.started_by),
      closedAt: r.closed_at,
      closedBy: who(r.closed_by),
      closeReason: r.close_reason,
      contacts: r.psy_busca_contato
        .map((c) => ({
          id: c.id,
          date: c.contact_date,
          channel: c.channel,
          withWhom: c.with_whom,
          reached: c.reached,
          note: c.note,
          by: who(c.created_by),
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    })),
  };
}

export async function psiStart(studentId: string): Promise<Result> {
  const me = await psi();
  if (!me) return NO_ACCESS;
  const student = (await psiStudents()).find((s) => s.id === studentId);
  if (!student) return { ok: false, error: "Aluno não encontrado na Gestão de Vila." };
  const { error } = await createAdminClient().from("psy_busca").insert({
    organization_id: me.org,
    student_id: student.id,
    student_name: student.name,
    room_name: student.room,
    started_by: me.userId,
  });
  if (error)
    return {
      ok: false,
      error: error.code === "23505" ? "Este aluno já tem uma busca ativa aberta." : missingTable(error.message),
    };
  revalidatePath("/psicologia");
  return { ok: true };
}

const NOTE_MAX = 1000;

export async function psiAddContact(
  buscaId: string,
  input: { date: string; channel: string; withWhom: string; reached: boolean; note: string },
): Promise<Result<{ closed: boolean }>> {
  const me = await psi();
  if (!me) return NO_ACCESS;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date > todayISO())
    return { ok: false, error: "Data inválida (não pode ser no futuro)." };
  if (!CHANNELS.some((c) => c.key === input.channel)) return { ok: false, error: "Escolha o meio do contato." };
  const db = createAdminClient();
  const { data: busca } = await db
    .from("psy_busca")
    .select("id, closed_at, started_at")
    .eq("id", buscaId)
    .eq("organization_id", me.org)
    .maybeSingle();
  if (!busca) return { ok: false, error: "Busca não encontrada." };
  if (busca.closed_at) return { ok: false, error: "Esta busca já foi encerrada." };
  const { error } = await db.from("psy_busca_contato").insert({
    organization_id: me.org,
    busca_id: buscaId,
    contact_date: input.date,
    channel: input.channel,
    with_whom: input.withWhom.trim().slice(0, 120),
    reached: Boolean(input.reached),
    note: input.note.trim().slice(0, NOTE_MAX),
    created_by: me.userId,
  });
  if (error) return { ok: false, error: missingTable(error.message) };

  // 5º contato que conta: a busca se encerra sozinha.
  const { count } = await db
    .from("psy_busca_contato")
    .select("id", { count: "exact", head: true })
    .eq("busca_id", buscaId)
    .eq("reached", true);
  let closed = false;
  if ((count ?? 0) >= GOAL) {
    await db
      .from("psy_busca")
      .update({
        closed_at: new Date().toISOString(),
        closed_by: me.userId,
        close_reason: `${GOAL} contatos concluídos`,
        updated_at: new Date().toISOString(),
      })
      .eq("id", buscaId)
      .is("closed_at", null);
    closed = true;
  }
  revalidatePath("/psicologia");
  return { ok: true, closed };
}

/** Apaga um contato lançado por engano (só com a busca aberta). */
export async function psiRemoveContact(contactId: string): Promise<Result> {
  const me = await psi();
  if (!me) return NO_ACCESS;
  const db = createAdminClient();
  const { data } = await db
    .from("psy_busca_contato")
    .select("id, psy_busca(closed_at)")
    .eq("id", contactId)
    .eq("organization_id", me.org)
    .maybeSingle();
  const row = data as { id: string; psy_busca: { closed_at: string | null } | null } | null;
  if (!row) return { ok: false, error: "Contato não encontrado." };
  if (row.psy_busca?.closed_at) return { ok: false, error: "A busca já foi encerrada." };
  await db.from("psy_busca_contato").delete().eq("id", contactId);
  revalidatePath("/psicologia");
  return { ok: true };
}

export async function psiClose(buscaId: string, reason: string): Promise<Result> {
  const me = await psi();
  if (!me) return NO_ACCESS;
  const r = reason.trim().slice(0, 300);
  if (!r) return { ok: false, error: "Diga o motivo do encerramento." };
  const { error } = await createAdminClient()
    .from("psy_busca")
    .update({ closed_at: new Date().toISOString(), closed_by: me.userId, close_reason: r, updated_at: new Date().toISOString() })
    .eq("id", buscaId)
    .eq("organization_id", me.org)
    .is("closed_at", null);
  if (error) return { ok: false, error: missingTable(error.message) };
  revalidatePath("/psicologia");
  return { ok: true };
}
