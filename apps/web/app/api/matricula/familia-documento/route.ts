import { NextResponse } from "next/server";

import { storeEnrollmentDoc } from "@/lib/enrollment/doc-upload";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Documento enviado pela FAMÍLIA pelo link da matrícula (sem login: quem prova
 * o direito é o link de 64 caracteres, dentro do prazo, e o filho dessa família).
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  const childId = String(form?.get("child") ?? "");
  if (!/^[0-9a-f]{64}$/.test(token) || !/^[0-9a-f-]{36}$/.test(childId))
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const db = createAdminClient();
  const { data: fam } = await db
    .from("enrollment_family" as never)
    .select("id, expires_at")
    .eq("token", token)
    .maybeSingle();
  const f = fam as { id: string; expires_at: string } | null;
  if (!f || Date.parse(f.expires_at) < Date.now())
    return NextResponse.json(
      { error: "Link inválido ou vencido." },
      { status: 403 },
    );
  const { data: kid } = await db
    .from("enrollment_child" as never)
    .select("id")
    .eq("id", childId)
    .eq("family_id", f.id)
    .maybeSingle();
  if (!kid)
    return NextResponse.json(
      { error: "Ficha não encontrada." },
      { status: 404 },
    );
  const r = await storeEnrollmentDoc({
    where: { childId },
    key: String(form?.get("task") ?? ""),
    file: form?.get("file"),
    by: "família",
    allowNegotiation: false,
  });
  return r.ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: r.error }, { status: r.status });
}
