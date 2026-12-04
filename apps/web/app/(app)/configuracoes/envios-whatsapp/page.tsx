import Link from "next/link";

import { provisionAndGetActor } from "@/lib/actor";
import { PURPOSES, type Purpose } from "@/lib/meta/purposes";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Configurações → Envios do WhatsApp (só o administrador): cada mensagem dos
 * últimos 7 dias, da triagem (número interno) e das famílias (número oficial),
 * com hora, para quem, tipo e situação. Avisa quando o resumo das 7h30 não saiu.
 */

type Status = "enviada" | "na fila" | "erro" | "ignorada" | "cancelada";
interface Line {
  at: string;
  channel: "Interno" | "Oficial";
  to: string;
  kind: string;
  status: Status;
  detail: string;
}

const KIND: Record<string, string> = {
  triagem_resumo: "Resumo da triagem",
  triagem_ouvidoria: "Aviso da triagem (Ouvidoria)",
  pesquisa: "Pesquisa pós-reunião",
  pesquisa_confirmar: "Pesquisa: confirmar telefone",
  assigned: "Card atribuído",
  created: "Card criado",
  moved: "Card movido",
  reminder: "Lembrete de prazo",
};
const FILTERS = [
  { id: "", label: "Todos" },
  { id: "triagem", label: "Triagem" },
  { id: "familia", label: "Famílias" },
  { id: "erro", label: "Com erro" },
] as const;

const maskPhone = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.length < 8 ? p : `+${d.slice(0, 4)} •••• ${d.slice(-4)}`;
};
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Recife",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const recifeNow = () => new Date(Date.now() - 3 * 3_600_000);

export default async function EnviosWhatsappPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string }>;
}) {
  const actor = await provisionAndGetActor();
  if (!actor?.permissions.has("user:manage"))
    return <p className="mt-6 text-sm text-secondary">Só o administrador vê os envios do WhatsApp.</p>;
  const tipo = (await searchParams).tipo ?? "";
  const org = actor.organizationId as string;
  const db = createAdminClient();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();

  const [outbox, official, queue, recipients, digests] = await Promise.all([
    db
      .from("whatsapp_outbox")
      .select("created_at, sent_at, error, kind, phone, body, user:user_id(name)")
      .eq("organization_id", org)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(400),
    db
      .from("wa_send_log" as never)
      .select("created_at, purpose, template_name, to_phone, error, family:family_id(label)")
      .eq("organization_id", org)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(400),
    db
      .from("enrollment_message" as never)
      .select("due_at, updated_at, purpose, status, note, process:process_id(enrollment_family(label))")
      .eq("organization_id", org)
      .in("status", ["pendente", "erro", "ignorada", "cancelada"])
      .gte("updated_at", since)
      .order("due_at", { ascending: false })
      .limit(300),
    db.from("triage_recipient" as never).select("user_id").eq("organization_id", org).limit(1),
    db
      .from("triage_digest" as never)
      .select("user_id")
      .eq("organization_id", org)
      .eq("day", recifeNow().toISOString().slice(0, 10))
      .limit(1),
  ]);

  const lines: Line[] = [];
  for (const o of (outbox.data ?? []) as unknown as {
    created_at: string;
    sent_at: string | null;
    error: string | null;
    kind: string;
    phone: string;
    body: string;
    user: { name: string | null } | null;
  }[])
    lines.push({
      at: o.created_at,
      channel: "Interno",
      to: o.user?.name || maskPhone(o.phone),
      kind: KIND[o.kind] ?? (o.kind.startsWith("triagem_") ? "Aviso da triagem" : o.kind),
      status: o.sent_at ? "enviada" : o.error ? "erro" : "na fila",
      detail: o.error ?? o.body.split("\n")[0]!.slice(0, 90),
    });
  for (const w of (official.data ?? []) as unknown as {
    created_at: string;
    purpose: string;
    template_name: string;
    to_phone: string;
    error: string | null;
    family: { label: string } | null;
  }[])
    lines.push({
      at: w.created_at,
      channel: "Oficial",
      to: w.family?.label || maskPhone(w.to_phone),
      kind: PURPOSES[w.purpose as Purpose]?.label ?? w.purpose,
      status: w.error ? "erro" : "enviada",
      detail: w.error ?? `template ${w.template_name}`,
    });
  // Fila da família: o que ainda vai sair e o que não saiu (o enviado já está acima).
  for (const q of (queue.data ?? []) as unknown as {
    due_at: string;
    updated_at: string;
    purpose: string;
    status: string;
    note: string | null;
    process: { enrollment_family: { label: string } | null } | null;
  }[])
    lines.push({
      at: q.status === "pendente" ? q.due_at : q.updated_at,
      channel: "Oficial",
      to: q.process?.enrollment_family?.label ?? "família",
      kind: PURPOSES[q.purpose as Purpose]?.label ?? q.purpose,
      status: q.status === "pendente" ? "na fila" : (q.status as Status),
      detail: q.status === "pendente" ? `programada para ${fmt(q.due_at)}` : (q.note ?? ""),
    });

  const shown = lines
    .filter((l) =>
      tipo === "triagem"
        ? l.kind.includes("triagem")
        : tipo === "familia"
          ? l.channel === "Oficial"
          : tipo === "erro"
            ? l.status === "erro"
            : true,
    )
    .sort((a, b) => b.at.localeCompare(a.at));

  // Resumo das 7h30: em dia útil, depois das 7h45, alguém deveria ter recebido.
  const n = recifeNow();
  const weekday = n.getUTCDay() >= 1 && n.getUTCDay() <= 5;
  const late = n.getUTCHours() * 60 + n.getUTCMinutes() >= 7 * 60 + 45;
  const digestMissing =
    weekday && late && (recipients.data ?? []).length > 0 && !digests.error && (digests.data ?? []).length === 0;

  const STATUS_CLS: Record<Status, string> = {
    enviada: "bg-emerald-100 text-emerald-800",
    "na fila": "bg-sky-100 text-sky-800",
    erro: "bg-red-100 text-red-800",
    ignorada: "bg-neutral-100 text-neutral-600",
    cancelada: "bg-neutral-100 text-neutral-600",
  };

  return (
    <div className="mt-6 grid gap-4">
      <div>
        <h1 className="text-2xl text-primary">Envios do WhatsApp</h1>
        <p className="text-sm text-secondary">
          Últimos 7 dias. Interno: número da escola que manda a triagem e os avisos da equipe. Oficial: número da
          Meta, que fala com as famílias.
        </p>
      </div>
      {digestMissing && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          O resumo da triagem das 7h30 de hoje não saiu para ninguém. A rotina tenta de novo até as 12h; se não sair,
          avise o suporte.
        </p>
      )}
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filtro">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={f.id ? `?tipo=${f.id}` : "?"}
            aria-current={tipo === f.id ? "page" : undefined}
            className={
              "rounded-full border px-3 py-1 " +
              (tipo === f.id ? "border-primary bg-primary text-white" : "border-neutral-300 text-neutral-700")
            }
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-secondary">
              <th className="px-4 py-3">Quando</th>
              <th className="px-4 py-3">Para</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Número</th>
              <th className="px-4 py-3">Situação</th>
              <th className="px-4 py-3">Detalhe</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-secondary">
                  Nenhum envio neste filtro.
                </td>
              </tr>
            ) : (
              shown.map((l, i) => (
                <tr key={i} className="border-b border-neutral-100 last:border-0">
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums text-secondary">{fmt(l.at)}</td>
                  <td className="px-4 py-2">{l.to}</td>
                  <td className="px-4 py-2">{l.kind}</td>
                  <td className="px-4 py-2 text-secondary">{l.channel}</td>
                  <td className="px-4 py-2">
                    <span className={"rounded-full px-2 py-0.5 text-xs font-medium " + STATUS_CLS[l.status]}>
                      {l.status}
                    </span>
                  </td>
                  <td className="max-w-[320px] truncate px-4 py-2 text-xs text-secondary" title={l.detail}>
                    {l.detail}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
