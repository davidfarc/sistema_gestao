import { NextResponse } from "next/server";

import { downloadFile, driveConfigured } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** PDF da ficha de negociação aceita, para a família baixar pelo link dela. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token) || !driveConfigured())
    return new NextResponse("Não encontrado.", { status: 404 });
  const { data } = await createAdminClient()
    .from("enrollment_negotiation" as never)
    .select("status, pdf_file_id, version, data")
    .eq("token", token)
    .maybeSingle();
  const n = data as {
    status: string;
    pdf_file_id: string;
    version: number;
    data: { aluno?: string };
  } | null;
  if (!n || n.status !== "aceita" || !n.pdf_file_id)
    return new NextResponse("O PDF ainda não está pronto.", { status: 404 });
  const bytes = await downloadFile(n.pdf_file_id).catch(() => null);
  if (!bytes)
    return new NextResponse(
      "Não foi possível baixar o PDF agora. Tente de novo em instantes.",
      { status: 502 },
    );
  const name = `ficha-de-negociacao-${(n.data.aluno ?? "aluno")
    .normalize("NFD")
    .replace(/[^\w]+/g, "-")
    .toLowerCase()}-v${n.version}.pdf`;
  return new NextResponse(bytes as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
