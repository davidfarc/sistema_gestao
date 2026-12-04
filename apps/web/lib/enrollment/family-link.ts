import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Validade do link da família (um lugar só para o link, o envio de documento e
 * o envio pelo WhatsApp oficial). O prazo é de 30 dias, mas enquanto houver
 * matrícula em andamento o link continua valendo: o processo pode passar de 30
 * dias e a família ainda agenda a anamnese por ele.
 */
export async function linkValid(
  familyId: string,
  expiresAt: string,
): Promise<boolean> {
  if (Date.parse(expiresAt) >= Date.now()) return true;
  const { data } = await createAdminClient()
    .from("enrollment_process" as never)
    .select("id")
    .eq("family_id", familyId)
    .is("archived_at", null)
    .neq("stage", "concluido")
    .limit(1);
  return Boolean(data?.length);
}

export interface LinkFamily {
  id: string;
  organization_id: string;
  label: string;
  data: Record<string, unknown>;
  expires_at: string;
}

/** A família do link, se o link for válido. */
export async function familyByToken(token: string): Promise<LinkFamily | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const { data } = await createAdminClient()
    .from("enrollment_family" as never)
    .select("id, organization_id, label, data, expires_at")
    .eq("token", token)
    .maybeSingle();
  const f = data as LinkFamily | null;
  return f && (await linkValid(f.id, f.expires_at)) ? f : null;
}
