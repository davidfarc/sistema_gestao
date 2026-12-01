import { OfficialWhatsapp } from "@/components/configuracoes/OfficialWhatsapp";
import { provisionAndGetActor } from "@/lib/actor";

export const dynamic = "force-dynamic";

export default async function WhatsappOficialPage() {
  const actor = await provisionAndGetActor();
  if (!actor?.permissions.has("board:configure")) {
    return <p className="mt-6 text-sm text-secondary">Só a gestão do sistema configura o WhatsApp oficial.</p>;
  }
  return <OfficialWhatsapp />;
}
