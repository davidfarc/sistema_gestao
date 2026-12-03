import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import type { Answers } from "@/lib/enrollment/schema";

/**
 * Banco de Responsáveis (migration 0077): utilidades do servidor.
 * Telefone sempre em "+55DDDNÚMERO"; CPF só com dígitos.
 */

export { ROLES, ROLE_LABEL, type Role } from "./roles";
import type { Role } from "./roles";

export function normPhone(raw: unknown): string {
  const d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55"))
    return `+${d}`;
  if (
    d.length >= 8 &&
    String(raw ?? "")
      .trim()
      .startsWith("+")
  )
    return `+${d}`; // estrangeiro
  return "";
}

export function normCpf(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const d = s.replace(/\D/g, "");
  return d.length === 11 ? d : s.toUpperCase();
}

export function plain(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Nomes "parecidos": mesmo primeiro e último nome, ou um contém o outro. */
export function similarName(a: string, b: string): boolean {
  const x = plain(a)
    .split(" ")
    .filter((w) => w.length > 1);
  const y = plain(b)
    .split(" ")
    .filter((w) => w.length > 1);
  if (x.length === 0 || y.length === 0) return false;
  if (x[0] === y[0] && x[x.length - 1] === y[y.length - 1]) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 2 && short.every((w) => long.includes(w));
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const date = (v: unknown) =>
  /^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : null;

/**
 * Ficha 1 enviada: o aluno entra (ou é atualizado) como "matrícula" e mãe, pai
 * e responsável financeiro entram no banco com os papéis. Falhar aqui nunca
 * impede o envio da ficha.
 */
export async function guardiansFromFicha1(
  organizationId: string,
  childId: string,
  a: Answers,
): Promise<void> {
  try {
    const db = createAdminClient();
    const name = str(a.aluno_nome);
    if (!name) return;
    const row = {
      name,
      birth: date(a.aluno_nascimento),
      room: str(a.turma),
      updated_at: new Date().toISOString(),
    };
    const { data: found } = await db
      .from("student" as never)
      .select("id")
      .eq("enrollment_child_id", childId)
      .maybeSingle();
    let studentId = (found as { id: string } | null)?.id;
    if (studentId) {
      await db
        .from("student" as never)
        .update(row as never)
        .eq("id", studentId);
    } else {
      const { data, error } = await db
        .from("student" as never)
        .insert({
          ...row,
          organization_id: organizationId,
          enrollment_child_id: childId,
          status: "matricula",
        } as never)
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      studentId = (data as { id: string }).id;
    }

    const guarda = str(a.guarda);
    const fin = str(a.fin_quem);
    const legal = (p: "mae" | "pai") =>
      guarda === "Pais vivem juntos" ||
      guarda === "Guarda compartilhada" ||
      (p === "mae" && guarda === "Guarda unilateral da mãe") ||
      (p === "pai" && guarda === "Guarda unilateral do pai");

    const people: { prefix: string; roles: Role[]; relation: string }[] = [
      {
        prefix: "mae",
        roles: [
          "mae",
          ...(legal("mae") ? (["legal"] as Role[]) : []),
          ...(fin === "Mãe" ? (["financeiro"] as Role[]) : []),
        ],
        relation: "Mãe (Ficha 1)",
      },
      {
        prefix: "pai",
        roles: [
          "pai",
          ...(legal("pai") ? (["legal"] as Role[]) : []),
          ...(fin === "Pai" ? (["financeiro"] as Role[]) : []),
        ],
        relation: "Pai (Ficha 1)",
      },
    ];
    if (fin === "Outra pessoa")
      people.push({
        prefix: "fin",
        roles: ["financeiro"],
        relation: `${str(a.fin_parentesco) || "Financeiro"} (Ficha 1)`,
      });

    for (const p of people) {
      const pname = str(a[`${p.prefix}_nome`]);
      if (!pname) continue;
      const { data: gid, error } = await db.rpc(
        "guardian_upsert" as never,
        {
          p_org: organizationId,
          p_name: pname,
          p_cpf: normCpf(a[`${p.prefix}_cpf`]),
          p_phone: normPhone(a[`${p.prefix}_celular`]),
          p_email: str(a[`${p.prefix}_email`]).toLowerCase(),
          p_birth: date(a[`${p.prefix}_nascimento`]),
          p_source: "ficha",
          p_external: "",
        } as never,
      );
      if (error) throw new Error(error.message);
      await db.rpc(
        "guardian_link" as never,
        {
          p_guardian: gid,
          p_student: studentId,
          p_roles: p.roles,
          p_relation: p.relation,
        } as never,
      );
    }
  } catch (e) {
    console.error(
      "banco de responsáveis (ficha 1):",
      e instanceof Error ? e.message : e,
    );
  }
}
