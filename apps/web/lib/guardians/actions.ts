"use server";

import { ForbiddenError, type Actor } from "@ecco/core";

import { requireActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";

import { normCpf, normPhone, plain, similarName } from "./bank";
import { ROLES, type Role } from "./roles";

/**
 * Banco de Responsáveis (migration 0077).
 * - Gestão de Vila (`salas:manage`): vê tudo, cria, edita e liga a alunos.
 * - Demais usuários internos: só a busca do autocompletar (nome, celular
 *   mascarado e nomes dos alunos) e o cadastro com a trava de duplicidade.
 */

export interface GuardianStudent {
  id: string;
  name: string;
  room: string;
  status: "ativo" | "matricula" | "inativo";
  roles: Role[];
  relation: string;
}
export interface GuardianRow {
  id: string;
  name: string;
  cpf: string;
  phone: string;
  email: string;
  source: "activesoft" | "ficha" | "manual";
  notes: string;
  students: GuardianStudent[];
}
export interface GuardianHit {
  id: string;
  name: string;
  phone: string; // mascarado para quem não tem Gestão de Vila
  email: string;
  students: string[];
}

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const isVila = (a: Actor) => a.permissions.has("salas:manage");

async function internal(): Promise<Actor> {
  const actor = await requireActor();
  if (!actor.isInternal) throw new ForbiddenError("Sem acesso.");
  return actor;
}
async function vila(): Promise<Actor> {
  const actor = await internal();
  if (!isVila(actor)) throw new ForbiddenError("Sem acesso à Gestão de Vila.");
  return actor;
}

const MISSING =
  "O Banco de Responsáveis ainda não está ativo (falta aplicar a migration 0077).";

async function search(
  org: string,
  q: string,
  role = "",
  limit = 50,
): Promise<GuardianRow[] | null> {
  const { data, error } = await createAdminClient().rpc(
    "guardian_search" as never,
    {
      p_org: org,
      p_q: q.slice(0, 100),
      p_role: role,
      p_limit: limit,
    } as never,
  );
  if (error) return null;
  return (data ?? []) as unknown as GuardianRow[];
}

function mask(phone: string): string {
  return phone ? `${phone.slice(0, 5)} •••• ${phone.slice(-4)}` : "";
}

/** Tela da Gestão de Vila. `null` = migration não aplicada. */
export async function listGuardians(
  q: string,
  role: string,
): Promise<GuardianRow[] | null> {
  const actor = await vila();
  return search(
    actor.organizationId as string,
    q,
    (ROLES as readonly string[]).includes(role) ? role : "",
    300,
  );
}

/** Autocompletar em qualquer tela de cadastro (todos os usuários internos). */
export async function findGuardians(q: string): Promise<GuardianHit[]> {
  const actor = await internal();
  if (plain(q).length < 3 && q.replace(/\D/g, "").length < 4) return [];
  const rows = (await search(actor.organizationId as string, q, "", 8)) ?? [];
  const full = isVila(actor);
  return rows.map((g) => ({
    id: g.id,
    name: g.name,
    phone: full ? g.phone : mask(g.phone),
    email: full ? g.email : "",
    students: g.students.map((s) => s.name),
  }));
}

/** Contato completo de um responsável escolhido no autocompletar (para preencher um cadastro). */
export async function guardianContact(
  id: string,
): Promise<{ name: string; phone: string; email: string } | null> {
  const actor = await internal();
  const { data } = await createAdminClient()
    .from("guardian" as never)
    .select("name, phone, email")
    .eq("id", id)
    .eq("organization_id", actor.organizationId as string)
    .is("archived_at", null)
    .maybeSingle();
  return (
    (data as { name: string; phone: string; email: string } | null) ?? null
  );
}

export interface DuplicateCheck {
  /** Mesmo CPF ou mesmo celular: não deixa criar. */
  blocked: { id: string; name: string; reason: string } | null;
  /** Nomes parecidos: pede confirmação forte. */
  similar: GuardianHit[];
}

async function duplicates(
  org: string,
  input: { name: string; cpf: string; phone: string },
  exceptId?: string,
  full = false,
): Promise<DuplicateCheck> {
  const db = createAdminClient();
  const cpf = normCpf(input.cpf);
  const phone = normPhone(input.phone);
  if (cpf) {
    const { data } = await db
      .from("guardian" as never)
      .select("id, name")
      .eq("organization_id", org)
      .eq("cpf", cpf)
      .is("archived_at", null)
      .limit(1);
    const hit = ((data ?? []) as { id: string; name: string }[]).find(
      (g) => g.id !== exceptId,
    );
    if (hit)
      return {
        blocked: { ...hit, reason: "Já existe um responsável com este CPF." },
        similar: [],
      };
  }
  if (phone) {
    const { data } = await db
      .from("guardian" as never)
      .select("id, name")
      .eq("organization_id", org)
      .eq("phone", phone)
      .is("archived_at", null)
      .limit(5);
    const hit = ((data ?? []) as { id: string; name: string }[]).find(
      (g) => g.id !== exceptId,
    );
    if (hit)
      return {
        blocked: {
          ...hit,
          reason: "Já existe um responsável com este celular.",
        },
        similar: [],
      };
  }
  const words = plain(input.name)
    .split(" ")
    .filter((w) => w.length > 2);
  if (words.length === 0) return { blocked: null, similar: [] };
  const rows =
    (await search(org, `${words[0]} ${words[words.length - 1]}`, "", 20)) ?? [];
  const similar = rows
    .filter((g) => g.id !== exceptId && similarName(g.name, input.name))
    .slice(0, 5)
    .map((g) => ({
      id: g.id,
      name: g.name,
      phone: full ? g.phone : mask(g.phone),
      email: "",
      students: g.students.map((s) => s.name),
    }));
  return { blocked: null, similar };
}

export async function checkGuardian(input: {
  name: string;
  cpf: string;
  phone: string;
}): Promise<DuplicateCheck> {
  const actor = await internal();
  return duplicates(
    actor.organizationId as string,
    input,
    undefined,
    isVila(actor),
  );
}

/**
 * Cria um responsável. Bloqueia CPF ou celular repetido; com nome parecido,
 * só cria se `confirmNew` vier marcado (a pessoa confirmou que é outra).
 */
export async function createGuardian(input: {
  name: string;
  cpf: string;
  phone: string;
  email: string;
  notes?: string;
  confirmNew?: boolean;
}): Promise<
  R<{ id: string }> | ({ ok: false; error: string } & DuplicateCheck)
> {
  const actor = await internal();
  const org = actor.organizationId as string;
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.split(" ").length < 2)
    return { ok: false, error: "Escreva o nome completo." };
  const phone = normPhone(input.phone);
  if (input.phone.trim() && !phone)
    return { ok: false, error: "Celular inválido. Use DDD + número." };
  const dup = await duplicates(
    org,
    { name, cpf: input.cpf, phone: input.phone },
    undefined,
    isVila(actor),
  );
  if (dup.blocked) return { ok: false, error: dup.blocked.reason, ...dup };
  if (dup.similar.length > 0 && !input.confirmNew) {
    return {
      ok: false,
      error:
        "Há responsáveis com nome parecido. Confira se não é a mesma pessoa.",
      ...dup,
    };
  }
  const { data, error } = await createAdminClient()
    .from("guardian" as never)
    .insert({
      organization_id: org,
      name,
      cpf: normCpf(input.cpf),
      phone,
      email: input.email.trim().toLowerCase(),
      notes: isVila(actor) ? (input.notes ?? "").trim() : "",
      source: "manual",
      created_by: actor.userId,
    } as never)
    .select("id")
    .single();
  if (error) {
    if (error.message.includes("guardian_cpf_uq"))
      return { ok: false, error: "Já existe um responsável com este CPF." };
    return {
      ok: false,
      error: error.message.includes("guardian") ? MISSING : error.message,
    };
  }
  return { ok: true, id: (data as { id: string }).id };
}

export async function updateGuardian(
  id: string,
  input: {
    name: string;
    cpf: string;
    phone: string;
    email: string;
    notes: string;
  },
): Promise<R> {
  const actor = await vila();
  const org = actor.organizationId as string;
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "O nome não pode ficar vazio." };
  const phone = normPhone(input.phone);
  if (input.phone.trim() && !phone)
    return { ok: false, error: "Celular inválido. Use DDD + número." };
  const dup = await duplicates(
    org,
    { name, cpf: input.cpf, phone: input.phone },
    id,
    true,
  );
  if (dup.blocked)
    return { ok: false, error: `${dup.blocked.reason} (${dup.blocked.name})` };
  const { error } = await createAdminClient()
    .from("guardian" as never)
    .update({
      name,
      cpf: normCpf(input.cpf),
      phone,
      email: input.email.trim().toLowerCase(),
      notes: input.notes.trim(),
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", id)
    .eq("organization_id", org);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function archiveGuardian(id: string): Promise<R> {
  const actor = await vila();
  const { error } = await createAdminClient()
    .from("guardian" as never)
    .update({ archived_at: new Date().toISOString() } as never)
    .eq("id", id)
    .eq("organization_id", actor.organizationId as string);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function findStudents(
  q: string,
): Promise<{ id: string; name: string; room: string; status: string }[]> {
  const actor = await vila();
  const { data } = await createAdminClient().rpc(
    "student_search" as never,
    { p_org: actor.organizationId, p_q: q.slice(0, 100), p_limit: 15 } as never,
  );
  return (data ?? []) as unknown as {
    id: string;
    name: string;
    room: string;
    status: string;
  }[];
}

/** Define os papéis de uma pessoa para um aluno (cria a ligação se não houver). Pode ficar sem papel. */
export async function setGuardianRoles(
  guardianId: string,
  studentId: string,
  roles: string[],
): Promise<R> {
  const actor = await vila();
  const org = actor.organizationId as string;
  const clean = ROLES.filter((r) => roles.includes(r));
  const db = createAdminClient();
  const [{ data: g }, { data: s }] = await Promise.all([
    db
      .from("guardian" as never)
      .select("id")
      .eq("id", guardianId)
      .eq("organization_id", org)
      .maybeSingle(),
    db
      .from("student" as never)
      .select("id")
      .eq("id", studentId)
      .eq("organization_id", org)
      .maybeSingle(),
  ]);
  if (!g || !s)
    return { ok: false, error: "Responsável ou aluno não encontrado." };
  const { error } = await db
    .from("guardian_student" as never)
    .upsert(
      {
        guardian_id: guardianId,
        student_id: studentId,
        organization_id: org,
        roles: clean,
      } as never,
      { onConflict: "guardian_id,student_id" },
    );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function unlinkGuardian(
  guardianId: string,
  studentId: string,
): Promise<R> {
  const actor = await vila();
  const { error } = await createAdminClient()
    .from("guardian_student" as never)
    .delete()
    .eq("guardian_id", guardianId)
    .eq("student_id", studentId)
    .eq("organization_id", actor.organizationId as string);
  return error ? { ok: false, error: error.message } : { ok: true };
}
