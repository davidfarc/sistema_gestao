import { NextResponse } from "next/server";

import { provisionAndGetActor } from "@/lib/actor";
import { canManageEnrollment } from "@/lib/enrollment/access";
import { FORMS, formAnswers } from "@/lib/enrollment/forms";
import { familyDetail } from "@/lib/enrollment/staff";

export const dynamic = "force-dynamic";

/**
 * Dados de uma família em JSON, um registro por filho (família + criança), com
 * o rótulo de cada pergunta. É o que o script da secretaria lê para lançar a
 * matrícula no ActiveSoft. Só para quem cuida das matrículas (canManageEnrollment).
 */
export async function GET(request: Request) {
  const actor = await provisionAndGetActor();
  if (!canManageEnrollment(actor))
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const url = new URL(request.url);
  const familyId = url.searchParams.get("familia") ?? "";
  const formId = url.searchParams.get("ficha") ?? "cadastro_matricula";
  const form = FORMS[formId];
  if (!form || !/^[0-9a-f-]{36}$/.test(familyId))
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const d = await familyDetail(familyId, formId);
  if (!d)
    return NextResponse.json(
      { error: "Família não encontrada." },
      { status: 404 },
    );

  const labels: Record<string, string> = {};
  for (const s of form.sections)
    for (const f of s.fields) if (f.type !== "info") labels[f.id] = f.label.pt;
  const registros = d.children.map((c) => ({
    crianca_id: c.id,
    enviada_em: c.submitted[formId] ?? null,
    respostas: formAnswers(formId, d.family, c.allData),
  }));
  return new NextResponse(
    JSON.stringify(
      {
        familia: d.label,
        ficha: form.id,
        versao: form.version,
        rotulos: labels,
        registros,
      },
      null,
      2,
    ),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="matricula-${familyId.slice(0, 8)}.json"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
