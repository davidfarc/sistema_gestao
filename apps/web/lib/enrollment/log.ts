import "server-only";

import { provisionAndGetActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";

import { canManageEnrollment } from "./access";

import type { Answers } from "./schema";

/**
 * Histórico de edições das fichas (migration 0076): quem, quando e quais
 * campos. Guarda só os nomes dos campos, nunca os valores. Falhar aqui nunca
 * impede a família de salvar.
 */

export type Editor = {
  kind: "familia" | "equipe" | "sistema";
  userId?: string;
  name?: string;
};

/** Quem está salvando: um usuário logado da equipe (Gestão de Vila) ou a família pelo link. */
export async function currentEditor(): Promise<Editor> {
  const actor = await provisionAndGetActor().catch(() => null);
  if (!canManageEnrollment(actor)) return { kind: "familia" };
  return { kind: "equipe", userId: actor!.userId as string };
}

/** Campos cujo valor mudou de fato. */
export function changedFields(before: Answers, patch: Answers): string[] {
  return Object.keys(patch).filter(
    (k) =>
      JSON.stringify(before[k] ?? null) !== JSON.stringify(patch[k] ?? null),
  );
}

const MERGE_MINUTES = 30;

export async function logEdit(input: {
  organizationId: string;
  familyId: string;
  childId?: string | null;
  formId: string;
  action: "criacao" | "edicao" | "envio" | "novo_filho";
  fields?: string[];
  editor: Editor;
}): Promise<void> {
  const fields = input.fields ?? [];
  if (input.action === "edicao" && fields.length === 0) return;
  try {
    const db = createAdminClient();
    const now = new Date().toISOString();
    if (input.action === "edicao") {
      // Mudanças seguidas da mesma pessoa na mesma ficha viram uma linha só.
      let q = db
        .from("enrollment_edit_log" as never)
        .select("id, fields")
        .eq("family_id", input.familyId)
        .eq("form_id", input.formId)
        .eq("action", "edicao")
        .eq("editor_kind", input.editor.kind)
        .gt("at", new Date(Date.now() - MERGE_MINUTES * 60_000).toISOString())
        .order("at", { ascending: false })
        .limit(1);
      q = input.childId
        ? q.eq("child_id", input.childId)
        : q.is("child_id", null);
      q = input.editor.userId
        ? q.eq("editor_user_id", input.editor.userId)
        : q.is("editor_user_id", null);
      const { data: last } = await q.maybeSingle();
      const row = last as { id: string; fields: string[] } | null;
      if (row) {
        const merged = Array.from(new Set([...(row.fields ?? []), ...fields]));
        await db
          .from("enrollment_edit_log" as never)
          .update({ fields: merged, at: now } as never)
          .eq("id", row.id);
        return;
      }
    }
    let name = "";
    if (input.editor.userId) {
      const { data: u } = await db
        .from("app_user")
        .select("name, email")
        .eq("id", input.editor.userId)
        .maybeSingle();
      const user = u as { name: string | null; email: string | null } | null;
      name = user?.name || user?.email || "";
    }
    await db.from("enrollment_edit_log" as never).insert({
      organization_id: input.organizationId,
      family_id: input.familyId,
      child_id: input.childId ?? null,
      form_id: input.formId,
      action: input.action,
      editor_kind: input.editor.kind,
      editor_user_id: input.editor.userId ?? null,
      editor_name: name,
      fields,
      started_at: now,
      at: now,
    } as never);
  } catch (e) {
    console.error("histórico da ficha:", e instanceof Error ? e.message : e);
  }
}
