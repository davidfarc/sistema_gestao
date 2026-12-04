import { NextResponse } from "next/server";

import { provisionAndGetActor } from "@/lib/actor";
import { actorName, canManageEnrollment } from "@/lib/enrollment/access";
import { storeEnrollmentDoc } from "@/lib/enrollment/doc-upload";

export const dynamic = "force-dynamic";

/** Documento anexado pela EQUIPE no card do Quadro de Matrículas (vai para o Drive). */
export async function POST(request: Request) {
  const actor = await provisionAndGetActor();
  if (!actor || !canManageEnrollment(actor))
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const id = String(form?.get("process") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id))
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const r = await storeEnrollmentDoc({
    where: { processId: id, organizationId: actor.organizationId as string },
    key: String(form?.get("task") ?? ""),
    file: form?.get("file"),
    by: await actorName(actor.userId as string),
    allowNegotiation: true,
  });
  return r.ok
    ? NextResponse.json(r)
    : NextResponse.json({ error: r.error }, { status: r.status });
}
