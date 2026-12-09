import { NextResponse } from "next/server";

import { provisionAndGetActor } from "@/lib/actor";
import { canManageEnrollment } from "@/lib/enrollment/access";
import { activesoftStudents } from "@/lib/enrollment/activesoft-server";

export const dynamic = "force-dynamic";

/** Alunos na etapa Contrato, para a secretaria escolher na extensão do ActiveSoft. */
export async function GET() {
  const actor = await provisionAndGetActor();
  if (!actor)
    return NextResponse.json(
      { error: "Entre no sistema de gestão para continuar." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  if (!canManageEnrollment(actor))
    return NextResponse.json(
      { error: "Sem acesso às matrículas." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  const alunos = await activesoftStudents(actor.organizationId as string);
  return NextResponse.json({ alunos }, { headers: { "Cache-Control": "no-store" } });
}
