"use server";

import { randomBytes } from "node:crypto";

import { requireEnrollmentActor } from "./access";
import { prisma } from "@/lib/anamnese/db";
import { createAdminClient } from "@/lib/supabase/admin";

import { TURMAS } from "./form1";
import { FORMS } from "./forms";
import { schoolYears } from "./negotiation";
import { logEdit } from "./log";
import type { Answers } from "./schema";

/**
 * Lado da EQUIPE das fichas de matrícula: quem cuida das matrículas (canManageEnrollment)
 * cria o link da família (com os dados da anamnese), acompanha e baixa as
 * respostas para lançar no ActiveSoft.
 */

const LINK_DAYS = 30;

export interface FamilyRow {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  children: {
    id: string;
    name: string;
    turma: string;
    submitted: Record<string, string>;
    archived: boolean;
  }[];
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

const appUrl = () =>
  (process.env.APP_URL ?? "https://gestao.eccoprime.com.br").replace(
    /\/+$/,
    "",
  );
const linkOf = (token: string) => `${appUrl()}/matricula/${token}`;

/**
 * Famílias com os filhos. Arquivar o card arquiva a matrícula: por padrão a
 * lista mostra só as ativas; `archived` mostra só as arquivadas.
 */
export async function listFamilies(archived = false): Promise<FamilyRow[]> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  const { data: fams } = await db
    .from("enrollment_family" as never)
    .select("id, label, created_at, expires_at")
    .eq("organization_id", actor.organizationId as string)
    .order("created_at", { ascending: false })
    .limit(300);
  const list = (fams ?? []) as unknown as {
    id: string;
    label: string;
    created_at: string;
    expires_at: string;
  }[];
  if (!list.length) return [];
  const { data: kids } = await db
    .from("enrollment_child" as never)
    .select(
      "id, family_id, position, data, submitted, enrollment_process(archived_at)",
    )
    .in(
      "family_id",
      list.map((f) => f.id),
    )
    .order("position");
  const byFamily = new Map<string, FamilyRow["children"]>();
  for (const k of (kids ?? []) as unknown as {
    id: string;
    family_id: string;
    data: Record<string, Answers>;
    submitted: Record<string, string>;
    enrollment_process:
      | { archived_at: string | null }
      | { archived_at: string | null }[]
      | null;
  }[]) {
    const proc = Array.isArray(k.enrollment_process)
      ? k.enrollment_process[0]
      : k.enrollment_process;
    const isArchived = Boolean(proc?.archived_at);
    if (isArchived !== archived) continue;
    const a = k.data?.cadastro_matricula ?? {};
    const row = {
      id: k.id,
      name: String(a.aluno_nome ?? ""),
      turma: String(a.turma ?? ""),
      submitted: k.submitted ?? {},
      archived: isArchived,
    };
    byFamily.set(k.family_id, [...(byFamily.get(k.family_id) ?? []), row]);
  }
  const withKids = new Set(
    ((kids ?? []) as { family_id: string }[]).map((k) => k.family_id),
  );
  return (
    list
      // Família sem filho nenhum (recém-criada) aparece entre as ativas.
      .filter((f) =>
        byFamily.has(f.id) ? true : !archived && !withKids.has(f.id),
      )
      .map((f) => ({
        id: f.id,
        label: f.label,
        createdAt: f.created_at,
        expiresAt: f.expires_at,
        children: byFamily.get(f.id) ?? [],
      }))
  );
}

/** Só o administrador (Gestor) exclui matrículas. */
export async function canDeleteEnrollment(): Promise<boolean> {
  const actor = await requireEnrollmentActor();
  return actor.permissions.has("user:manage");
}

/**
 * Exclui a matrícula de um aluno (só o administrador): card, processo,
 * negociação, mensagens e a criança; a família também, se não tiver outro
 * filho. Os arquivos no Google Drive e o agendamento na Central ficam.
 */
export async function deleteEnrollment(
  childId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireEnrollmentActor();
  if (!actor.permissions.has("user:manage"))
    return { ok: false, error: "Só o administrador pode excluir matrículas." };
  const db = createAdminClient();
  const { data: kid } = await db
    .from("enrollment_child" as never)
    .select("id, family_id, enrollment_process(card_id)")
    .eq("id", childId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  const k = kid as {
    id: string;
    family_id: string;
    enrollment_process:
      | { card_id: string | null }
      | { card_id: string | null }[]
      | null;
  } | null;
  if (!k) return { ok: false, error: "Matrícula não encontrada." };
  const proc = Array.isArray(k.enrollment_process)
    ? k.enrollment_process[0]
    : k.enrollment_process;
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
  const { count } = await db
    .from("enrollment_child" as never)
    .select("id", { count: "exact", head: true })
    .eq("family_id", k.family_id);
  if (!count)
    await db
      .from("enrollment_family" as never)
      .delete()
      .eq("id", k.family_id);
  return { ok: true };
}

/** Procura agendamentos de anamnese (nome do aluno ou do responsável) para aproveitar os dados. */
export async function searchAnamnese(q: string): Promise<AnamneseHit[]> {
  await requireEnrollmentActor();
  const term = q.trim();
  if (term.length < 3) return [];
  const rows = await prisma.appointment.findMany({
    where: {
      anonymizedAt: null,
      status: { in: ["CONFIRMED", "COMPLETED"] },
      OR: [
        { studentName: { contains: term, mode: "insensitive" } },
        { guardianName: { contains: term, mode: "insensitive" } },
      ],
    },
    orderBy: { startsAt: "desc" },
    take: 8,
    select: {
      id: true,
      guardianName: true,
      studentName: true,
      studentClass: true,
      phone: true,
      email: true,
      startsAt: true,
    },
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
  guardianId?: string;
  /** Nova matrícula: aluno, turma e ano já escolhidos pela equipe. */
  student?: { name: string; turma: string; ano: string };
}): Promise<
  | { ok: true; id: string; link: string; childId: string }
  | { ok: false; error: string }
> {
  const actor = await requireEnrollmentActor();
  let label = input.label.trim();
  const family: Answers = {};
  const child: Answers = {
    ano_letivo: input.student?.ano || schoolYears().preferred,
  };

  if (input.appointmentId) {
    const a = await prisma.appointment.findUnique({
      where: { id: input.appointmentId },
      select: {
        guardianName: true,
        studentName: true,
        studentClass: true,
        phone: true,
        email: true,
      },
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
  if (input.guardianId) {
    // Responsável escolhido no Banco de Responsáveis (0077).
    const { data } = await createAdminClient()
      .from("guardian" as never)
      .select("name, phone, email")
      .eq("id", input.guardianId)
      .eq("organization_id", actor.organizationId as string)
      .is("archived_at", null)
      .maybeSingle();
    const g = data as { name: string; phone: string; email: string } | null;
    if (g) {
      family.contato_nome = family.contato_nome || g.name;
      family.fam_celular = family.fam_celular || g.phone;
      family.fam_email = family.fam_email || g.email;
      if (!label) label = `Família de ${g.name}`;
    }
  }
  if (input.student?.name.trim()) child.aluno_nome = input.student.name.trim();
  if (input.student?.turma && TURMAS.includes(input.student.turma))
    child.turma = input.student.turma;
  if (!label)
    return {
      ok: false,
      error: "Dê um nome para identificar a família (ex.: Família Arcoverde).",
    };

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
    return {
      ok: false,
      error: error?.message.includes("enrollment_family")
        ? "Falta aplicar a migration 0072."
        : "Não foi possível criar.",
    };
  }
  const id = (data as { id: string }).id;
  const { data: kid } = await db
    .from("enrollment_child" as never)
    .insert({
      organization_id: actor.organizationId,
      family_id: id,
      position: 0,
      data: { cadastro_matricula: child },
    } as never)
    .select("id")
    .single();
  await logEdit({
    organizationId: actor.organizationId as string,
    familyId: id,
    formId: "cadastro_matricula",
    action: "criacao",
    // O que veio da anamnese entra como preenchido pelo sistema.
    fields: [...Object.keys(family), ...Object.keys(child)],
    editor: { kind: "equipe", userId: actor.userId as string },
  });
  return {
    ok: true,
    id,
    link: linkOf(token),
    childId: (kid as { id: string } | null)?.id ?? "",
  };
}

/** Link da família (e mais 30 dias de prazo, se pedido). */
export async function familyLink(
  familyId: string,
  renew = false,
): Promise<
  { ok: true; link: string; expiresAt: string } | { ok: false; error: string }
> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  if (renew) {
    await db
      .from("enrollment_family" as never)
      .update({
        expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString(),
      } as never)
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
  return f
    ? { ok: true, link: linkOf(f.token), expiresAt: f.expires_at }
    : { ok: false, error: "Família não encontrada." };
}

export interface FamilyDetail {
  label: string;
  family: Answers;
  children: {
    id: string;
    data: Answers;
    allData: Record<string, Answers>;
    submitted: Record<string, string>;
  }[];
  /** Documentos anexados: link temporário (10 minutos). */
  docs: Record<string, { name: string; url: string }>;
}

export async function familyDetail(
  familyId: string,
  formId = "cadastro_matricula",
): Promise<FamilyDetail | null> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  const { data: f } = await db
    .from("enrollment_family" as never)
    .select("label, data")
    .eq("id", familyId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  if (!f) return null;
  const fam = f as unknown as { label: string; data: Answers };
  const { data: kids } = await db
    .from("enrollment_child" as never)
    .select("id, data, submitted")
    .eq("family_id", familyId)
    .order("position");
  const children = (
    (kids ?? []) as unknown as {
      id: string;
      data: Record<string, Answers>;
      submitted: Record<string, string>;
    }[]
  ).map((k) => ({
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
        const { data: signed } = await db.storage
          .from("enrollment-docs")
          .createSignedUrl(path!, 600);
        if (signed?.signedUrl)
          docs[v] = { name: name ?? "arquivo", url: signed.signedUrl };
      }
    }
  }
  return { label: fam.label, family: fam.data ?? {}, children, docs };
}

export interface HistoryRow {
  at: string;
  startedAt: string;
  who: string;
  action: "criacao" | "edicao" | "envio" | "novo_filho";
  form: string;
  child: string;
  fields: string[];
}

/** Histórico de edições da família (quem, quando, quais campos), mais recente primeiro. */
export async function familyHistory(
  familyId: string,
): Promise<HistoryRow[] | null> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  const { data, error } = await db
    .from("enrollment_edit_log" as never)
    .select(
      "at, started_at, action, form_id, child_id, editor_kind, editor_name, fields",
    )
    .eq("family_id", familyId)
    .eq("organization_id", actor.organizationId as string)
    .order("at", { ascending: false })
    .limit(200);
  if (error) return null; // migration 0076 ainda não aplicada
  const { data: kids } = await db
    .from("enrollment_child" as never)
    .select("id, position, data")
    .eq("family_id", familyId);
  const childName = new Map(
    (
      (kids ?? []) as unknown as {
        id: string;
        position: number;
        data: Record<string, Answers>;
      }[]
    ).map((k) => [
      k.id,
      String(k.data?.cadastro_matricula?.aluno_nome ?? "").split(" ")[0] ||
        `Filho ${k.position + 1}`,
    ]),
  );
  return (
    (data ?? []) as unknown as {
      at: string;
      started_at: string;
      action: HistoryRow["action"];
      form_id: string;
      child_id: string | null;
      editor_kind: string;
      editor_name: string;
      fields: string[];
    }[]
  ).map((r) => {
    const form = FORMS[r.form_id];
    const labels = new Map<string, string>();
    for (const s of form?.sections ?? [])
      for (const f of s.fields) labels.set(f.id, f.label.pt);
    return {
      at: r.at,
      startedAt: r.started_at,
      who:
        r.editor_kind === "familia"
          ? "Família (pelo link)"
          : r.editor_kind === "sistema"
            ? "Sistema"
            : r.editor_name || "Equipe",
      action: r.action,
      form: r.form_id === "ficha_estudante" ? "Ficha 2" : "Ficha 1",
      child: r.child_id
        ? (childName.get(r.child_id) ?? "")
        : "dados da família",
      fields: (r.fields ?? []).map((f) => labels.get(f) ?? f),
    };
  });
}
