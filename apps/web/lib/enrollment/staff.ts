"use server";

import { randomBytes } from "node:crypto";

import { requireActor } from "@/lib/actor";
import { prisma } from "@/lib/anamnese/db";
import { createAdminClient } from "@/lib/supabase/admin";

import { TURMAS } from "./form1";
import { FORMS } from "./forms";
import type { Answers } from "./schema";

/**
 * Lado da EQUIPE das fichas de matrícula: quem tem acesso à Gestão de Vila
 * cria o link da família (com os dados da anamnese), acompanha e baixa as
 * respostas para lançar no ActiveSoft.
 */

const LINK_DAYS = 30;

export interface FamilyRow {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  children: { id: string; name: string; turma: string; submitted: Record<string, string> }[];
}

export interface AnamneseHit {
  id: string;
  guardianName: string;
  studentName: string;
  studentClass: string | null;
  phone: string;
  email: string;
  startsAt: string;
}

const appUrl = () => (process.env.APP_URL ?? "https://gestao.eccoprime.com.br").replace(/\/+$/, "");
const linkOf = (token: string) => `${appUrl()}/matricula/${token}`;

export async function listFamilies(): Promise<FamilyRow[]> {
  const actor = await requireActor("salas:manage");
  const db = createAdminClient();
  const { data: fams } = await db
    .from("enrollment_family" as never)
    .select("id, label, created_at, expires_at")
    .eq("organization_id", actor.organizationId as string)
    .order("created_at", { ascending: false })
    .limit(300);
  const list = (fams ?? []) as unknown as { id: string; label: string; created_at: string; expires_at: string }[];
  if (!list.length) return [];
  const { data: kids } = await db
    .from("enrollment_child" as never)
    .select("id, family_id, position, data, submitted")
    .in("family_id", list.map((f) => f.id))
    .order("position");
  const byFamily = new Map<string, FamilyRow["children"]>();
  for (const k of (kids ?? []) as unknown as { id: string; family_id: string; data: Record<string, Answers>; submitted: Record<string, string> }[]) {
    const a = k.data?.cadastro_matricula ?? {};
    const row = { id: k.id, name: String(a.aluno_nome ?? ""), turma: String(a.turma ?? ""), submitted: k.submitted ?? {} };
    byFamily.set(k.family_id, [...(byFamily.get(k.family_id) ?? []), row]);
  }
  return list.map((f) => ({ id: f.id, label: f.label, createdAt: f.created_at, expiresAt: f.expires_at, children: byFamily.get(f.id) ?? [] }));
}

/** Procura agendamentos de anamnese (nome do aluno ou do responsável) para aproveitar os dados. */
export async function searchAnamnese(q: string): Promise<AnamneseHit[]> {
  await requireActor("salas:manage");
  const term = q.trim();
  if (term.length < 3) return [];
  const rows = await prisma.appointment.findMany({
    where: {
      anonymizedAt: null,
      OR: [{ studentName: { contains: term, mode: "insensitive" } }, { guardianName: { contains: term, mode: "insensitive" } }],
    },
    orderBy: { startsAt: "desc" },
    take: 8,
    select: { id: true, guardianName: true, studentName: true, studentClass: true, phone: true, email: true, startsAt: true },
  });
  return rows.map((r) => ({ ...r, startsAt: r.startsAt.toISOString() }));
}

/** Turma da anamnese (texto livre) → uma das turmas da ficha, se der para reconhecer. */
function matchTurma(raw: string | null | undefined): string {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const k = key(raw ?? "");
  return (k && TURMAS.find((t) => key(t) === k)) || "";
}

export async function createFamily(input: {
  label: string;
  appointmentId?: string;
}): Promise<{ ok: true; id: string; link: string } | { ok: false; error: string }> {
  const actor = await requireActor("salas:manage");
  let label = input.label.trim();
  const family: Answers = {};
  const child: Answers = { ano_letivo: "2027" };

  if (input.appointmentId) {
    const a = await prisma.appointment.findUnique({
      where: { id: input.appointmentId },
      select: { guardianName: true, studentName: true, studentClass: true, phone: true, email: true },
    });
    if (a) {
      family.fam_celular = a.phone;
      family.fam_email = a.email;
      // Quem fez a anamnese: usado na saudação do WhatsApp (não é pergunta da ficha).
      family.contato_nome = a.guardianName;
      child.aluno_nome = a.studentName;
      const turma = matchTurma(a.studentClass);
      if (turma) child.turma = turma;
      if (!label) label = `${a.studentName} (resp.: ${a.guardianName})`;
    }
  }
  if (!label) return { ok: false, error: "Dê um nome para identificar a família (ex.: Família Arcoverde)." };

  const token = randomBytes(32).toString("hex");
  const db = createAdminClient();
  const { data, error } = await db
    .from("enrollment_family" as never)
    .insert({
      organization_id: actor.organizationId,
      label: label.slice(0, 200),
      token,
      expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString(),
      data: family,
      created_by: actor.userId,
    } as never)
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, error: error?.message.includes("enrollment_family") ? "Falta aplicar a migration 0072." : "Não foi possível criar." };
  }
  const id = (data as { id: string }).id;
  await db.from("enrollment_child" as never).insert({
    organization_id: actor.organizationId,
    family_id: id,
    position: 0,
    data: { cadastro_matricula: child },
  } as never);
  return { ok: true, id, link: linkOf(token) };
}

/** Link da família (e mais 30 dias de prazo, se pedido). */
export async function familyLink(familyId: string, renew = false): Promise<{ ok: true; link: string; expiresAt: string } | { ok: false; error: string }> {
  const actor = await requireActor("salas:manage");
  const db = createAdminClient();
  if (renew) {
    await db
      .from("enrollment_family" as never)
      .update({ expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString() } as never)
      .eq("id", familyId)
      .eq("organization_id", actor.organizationId as string);
  }
  const { data } = await db
    .from("enrollment_family" as never)
    .select("token, expires_at")
    .eq("id", familyId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  const f = data as { token: string; expires_at: string } | null;
  return f ? { ok: true, link: linkOf(f.token), expiresAt: f.expires_at } : { ok: false, error: "Família não encontrada." };
}

export interface FamilyDetail {
  label: string;
  family: Answers;
  children: { id: string; data: Answers; allData: Record<string, Answers>; submitted: Record<string, string> }[];
  /** Documentos anexados: link temporário (10 minutos). */
  docs: Record<string, { name: string; url: string }>;
}

export async function familyDetail(familyId: string, formId = "cadastro_matricula"): Promise<FamilyDetail | null> {
  const actor = await requireActor("salas:manage");
  const db = createAdminClient();
  const { data: f } = await db
    .from("enrollment_family" as never)
    .select("label, data")
    .eq("id", familyId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  if (!f) return null;
  const fam = f as unknown as { label: string; data: Answers };
  const { data: kids } = await db.from("enrollment_child" as never).select("id, data, submitted").eq("family_id", familyId).order("position");
  const children = ((kids ?? []) as unknown as { id: string; data: Record<string, Answers>; submitted: Record<string, string> }[]).map((k) => ({
    id: k.id,
    data: k.data?.[formId] ?? {},
    allData: k.data ?? {},
    submitted: k.submitted ?? {},
  }));
  const docs: FamilyDetail["docs"] = {};
  const form = FORMS[formId];
  for (const s of form?.sections ?? []) {
    for (const fd of s.fields) {
      if (fd.type !== "file") continue;
      for (const source of [fam.data, ...children.map((c) => c.data)]) {
        const v = source?.[fd.id];
        if (typeof v !== "string" || !v.includes("|")) continue;
        const [path, name] = v.split("|");
        const { data: signed } = await db.storage.from("enrollment-docs").createSignedUrl(path!, 600);
        if (signed?.signedUrl) docs[v] = { name: name ?? "arquivo", url: signed.signedUrl };
      }
    }
  }
  return { label: fam.label, family: fam.data ?? {}, children, docs };
}
