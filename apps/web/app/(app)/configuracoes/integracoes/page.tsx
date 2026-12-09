import { ActivesoftPanel } from "@/components/configuracoes/ActivesoftPanel";
import { TokensPanel } from "@/components/configuracoes/TokensPanel";
import { provisionAndGetActor } from "@/lib/actor";
import { listActivesoftYears, type AnoActivesoft } from "@/lib/enrollment/planos-actions";
import { listTokens } from "@/lib/integrations/actions";

export const dynamic = "force-dynamic";

/** Endereço do servidor MCP (Worker separado `ecco-mcp`). */
const MCP_URL = process.env.MCP_URL || "https://ecco-mcp.dafarc.workers.dev/mcp";

export default async function IntegracoesPage() {
  const actor = await provisionAndGetActor();
  const canTokens = Boolean(actor?.permissions.has("report:read"));
  const canActivesoft = Boolean(actor?.permissions.has("novos:manage"));
  if (!canTokens && !canActivesoft) {
    return (
      <p className="mt-6 text-sm text-secondary">
        Sua conta não tem a permissão “Relatórios para assistentes de IA” nem a
        gestão das matrículas. Peça à gestão do sistema, em Configurações → Papéis.
      </p>
    );
  }
  let tokens = null;
  if (canTokens) {
    try {
      tokens = await listTokens();
    } catch {
      tokens = null;
    }
  }
  let anos: AnoActivesoft[] = [];
  let anosError = "";
  if (canActivesoft) {
    const r = await listActivesoftYears().catch(() => ({
      ok: false as const,
      error: "Não foi possível ler os planos do ActiveSoft.",
    }));
    if (r.ok) anos = r.anos;
    else anosError = r.error;
  }
  return (
    <>
      {canTokens && <TokensPanel initialTokens={tokens} mcpUrl={MCP_URL} />}
      {canActivesoft && <ActivesoftPanel initial={anos} initialError={anosError} />}
    </>
  );
}
