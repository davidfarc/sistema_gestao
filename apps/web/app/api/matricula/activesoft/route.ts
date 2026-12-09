import { NextResponse } from "next/server";

import { provisionAndGetActor } from "@/lib/actor";
import { canManageEnrollment } from "@/lib/enrollment/access";
import { activesoftPackage } from "@/lib/enrollment/activesoft-server";

export const dynamic = "force-dynamic";

/**
 * "Pacote ActiveSoft" de um aluno (OpenSpec `lancamento-activesoft`): os dados
 * da matrícula já no formato das telas do ActiveSoft, para a extensão do
 * Chrome preencher. Só para a equipe logada que cuida das matrículas; nada é
 * público e nada é gravado. `?aluno=` é o id do processo (card) da matrícula.
 */
export async function GET(request: Request) {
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
  const id = new URL(request.url).searchParams.get("aluno") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id))
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const p = await activesoftPackage(id, actor.organizationId as string);
  if (!p)
    return NextResponse.json({ error: "Aluno não encontrado." }, { status: 404 });
  return NextResponse.json(p, { headers: { "Cache-Control": "no-store" } });
}
