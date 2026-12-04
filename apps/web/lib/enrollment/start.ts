"use server";

import { normPhone } from "@/lib/guardians/bank";
import { createAdminClient } from "@/lib/supabase/admin";

import { actorName, requireEnrollmentActor } from "./access";
import { linkAppointment, loadProc } from "./anamnese";
import { TURMAS } from "./form1";
import { logEdit } from "./log";
import { createFamily } from "./staff";

/**
 * "Nova matrícula" (Novos alunos → Matrículas e "+ Novo card" do pipeline
 * Matrículas): um processo por aluno. Cria a família (ou usa a mesma, para
 * irmãos), o aluno com nome, turma e ano, e devolve o card do pipeline.
 */

export interface FamilyOption {
  id: string;
  label: string;
  children: string[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Famílias que já têm o contato deste responsável (para matricular um irmão no mesmo link). */
export async function familiesForGuardian(
  guardianId: string,
): Promise<FamilyOption[]> {
  const actor = await requireEnrollmentActor();
  const db = createAdminClient();
  const { data: g } = await db
    .from("guardian" as never)
    .select("phone, email")
    .eq("id", guardianId)
    .eq("organization_id", actor.organizationId as string)
    .maybeSingle();
  const gg = g as { phone: string | null; email: string | null } | null;
  const phone = normPhone(gg?.phone ?? "");
  const email = (gg?.email ?? "").trim().toLowerCase();
  if (!phone && !email) return [];

  const { data: fams } = await db
    .from("enrollment_family" as never)
    .select("id, label, data, enrollment_child(data)")
    .eq("organization_id", actor.organizationId as string)
    .order("created_at", { ascending: false })
    .limit(500);
  type F = {
    id: string;
    label: string;
    data: Record<string, unknown>;
    enrollment_child: { data: Record<string, Record<string, unknown>> }[];
  };
  return ((fams ?? []) as unknown as F[])
    .filter((f) => {
      const d = f.data ?? {};
      const phones = [
        "fam_celular",
        "fin_celular",
        "mae_celular",
        "pai_celular",
      ].map((k) => normPhone(d[k]));
      const emails = ["fam_email", "fin_email", "mae_email", "pai_email"].map(
        (k) => str(d[k]).trim().toLowerCase(),
      );
      return (
        (phone && phones.includes(phone)) || (email && emails.includes(email))
      );
    })
    .slice(0, 5)
    .map((f) => ({
      id: f.id,
      label: f.label,
      children: (f.enrollment_child ?? [])
        .map((c) => str(c.data?.cadastro_matricula?.aluno_nome))
        .filter(Boolean),
    }));
}

export async function startEnrollment(input: {
  guardianId?: string;
  appointmentId?: string;
  familyId?: string;
  student: string;
  turma: string;
  ano: string;
}): Promise<
  | { ok: true; cardId: string | null; familyId: string }
  | { ok: false; error: string }
> {
  const actor = await requireEnrollmentActor();
  const student = input.student.trim();
  if (!student) return { ok: false, error: "Informe o nome do aluno." };
  if (!TURMAS.includes(input.turma))
    return { ok: false, error: "Escolha a turma." };
  if (!/^\d{4}$/.test(input.ano))
    return { ok: false, error: "Escolha o ano letivo." };
  if (!input.guardianId && !input.appointmentId && !input.familyId)
    return {
      ok: false,
      error: "Escolha o responsável (ou uma anamnese já marcada).",
    };

  const db = createAdminClient();
  if (input.appointmentId) {
    const { data: taken } = await db
      .from("enrollment_process" as never)
      .select("id")
      .eq("appointment_id", input.appointmentId)
      .maybeSingle();
    if (taken)
      return {
        ok: false,
        error: "Esta anamnese já está ligada a outra matrícula.",
      };
  }
  let familyId = input.familyId ?? "";
  let childId = "";

  if (familyId) {
    // Irmão: mais um aluno no mesmo link da família.
    const { data: fam } = await db
      .from("enrollment_family" as never)
      .select("id, enrollment_child(position)")
      .eq("id", familyId)
      .eq("organization_id", actor.organizationId as string)
      .maybeSingle();
    const f = fam as {
      id: string;
      enrollment_child: { position: number }[];
    } | null;
    if (!f) return { ok: false, error: "Família não encontrada." };
    const position =
      Math.max(-1, ...(f.enrollment_child ?? []).map((c) => c.position)) + 1;
    const { data: kid, error } = await db
      .from("enrollment_child" as never)
      .insert({
        organization_id: actor.organizationId,
        family_id: familyId,
        position,
        data: {
          cadastro_matricula: {
            aluno_nome: student,
            turma: input.turma,
            ano_letivo: input.ano,
          },
        },
      } as never)
      .select("id")
      .single();
    if (error || !kid)
      return { ok: false, error: "Não foi possível criar a matrícula." };
    childId = (kid as { id: string }).id;
    await logEdit({
      organizationId: actor.organizationId as string,
      familyId,
      childId,
      formId: "cadastro_matricula",
      action: "novo_filho",
      fields: ["aluno_nome", "turma", "ano_letivo"],
      editor: { kind: "equipe", userId: actor.userId as string },
    });
  } else {
    const r = await createFamily({
      label: "",
      guardianId: input.guardianId,
      appointmentId: input.appointmentId,
      student: { name: student, turma: input.turma, ano: input.ano },
    });
    if (!r.ok) return r;
    familyId = r.id;
    childId = r.childId;
  }

  // O processo (e o card) nascem por gatilho com o aluno (migrations 0078/0080).
  const { data: proc } = await db
    .from("enrollment_process" as never)
    .update({ turma: input.turma } as never)
    .eq("child_id", childId)
    .select("id, card_id")
    .maybeSingle();
  const pr = proc as { id: string; card_id: string | null } | null;
  if (pr && input.appointmentId) {
    const p = await loadProc({ id: pr.id });
    if (p)
      await linkAppointment(
        p,
        input.appointmentId,
        await actorName(actor.userId as string),
      );
  }
  return {
    ok: true,
    familyId,
    cardId: pr?.card_id ?? null,
  };
}
