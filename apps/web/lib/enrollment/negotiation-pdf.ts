import "server-only";

import { htmlToPdf, uploadFile } from "@/lib/drive/google";
import { createAdminClient } from "@/lib/supabase/admin";

import { driveName, ensureStudentFolder } from "./drive-folder";
import {
  negotiationHtml,
  type Acceptance,
  type NegotiationData,
} from "./negotiation";

export const appUrl = () =>
  (process.env.APP_URL ?? "https://gestao.eccoprime.com.br").replace(
    /\/+$/,
    "",
  );

export interface NegotiationRow {
  id: string;
  organization_id: string;
  process_id: string;
  version: number;
  status: "rascunho" | "enviada" | "aceita" | "cancelada";
  data: NegotiationData;
  terms: { id: string; title: string; text: string }[];
  token: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  accepted_name: string;
  accepted_cpf: string;
  accepted_ip: string;
  accepted_manual: boolean;
  pdf_file_id: string;
}

export const stamp = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Recife",
    dateStyle: "short",
    timeStyle: "short",
  });

export function acceptanceOf(n: NegotiationRow): Acceptance | null {
  if (n.status !== "aceita" || !n.accepted_at) return null;
  return {
    at: stamp(n.accepted_at),
    name: n.accepted_name,
    cpf: n.accepted_cpf,
    ip: n.accepted_ip,
    manual: n.accepted_manual,
  };
}

/** Gera o PDF timbrado (com o selo do aceite, se houver) e grava na pasta do aluno. Devolve o id do arquivo. */
export async function savePdf(n: NegotiationRow): Promise<string> {
  const db = createAdminClient();
  const { data } = await db
    .from("enrollment_process" as never)
    .select("id, drive_folder_id")
    .eq("id", n.process_id)
    .single();
  const p = data as unknown as { id: string; drive_folder_id: string };
  const folder = await ensureStudentFolder(p, n.data.aluno, n.data.turma);
  const html = negotiationHtml(n.data, {
    logoUrl: `${appUrl()}/brand/logo-colorida.png`,
    version: n.version,
    terms: n.terms,
    acceptance: acceptanceOf(n),
  });
  const name = driveName(
    `Ficha de negociação ${n.data.ano} - ${n.data.aluno} - v${n.version}${n.status === "aceita" ? " - aceita" : ""}`,
  );
  const bytes = await htmlToPdf(html, name, folder);
  const fileId = await uploadFile(
    { name: `${name}.pdf`, mimetype: "application/pdf", bytes },
    folder,
  );
  await db
    .from("enrollment_negotiation" as never)
    .update({
      pdf_file_id: fileId,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", n.id);
  return fileId;
}
