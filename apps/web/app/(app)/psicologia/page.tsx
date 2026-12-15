import { Lock } from "lucide-react";

import BuscaAtivaPsi from "@/components/psicologia/BuscaAtivaPsi";
import { provisionAndGetActor } from "@/lib/actor";
import { psiBuscas, psiStudents } from "@/lib/psicologia/actions";
import { todayISO } from "@/lib/salas/logic";

export const dynamic = "force-dynamic";

/** Busca ativa da psicologia: só quem tem o acesso "Psicologia". */
export default async function PsicologiaPage() {
  const actor = await provisionAndGetActor();
  if (!actor?.isInternal || !actor.permissions.has("psicologia:access")) {
    return (
      <div className="mx-auto mt-24 max-w-md rounded-2xl border border-black/5 bg-surface-low p-8 text-center">
        <Lock className="mx-auto mb-2 h-6 w-6 text-secondary" aria-hidden="true" />
        <p className="font-semibold text-primary">Sem acesso à Psicologia</p>
        <p className="mt-1 text-sm text-secondary">
          O acesso é liberado por um Gestor, em Configurações → Usuários (caixa “Psicologia”).
        </p>
      </div>
    );
  }
  const [students, res] = await Promise.all([psiStudents(), psiBuscas()]);
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-10">
      <BuscaAtivaPsi
        students={students}
        buscas={res.ok ? res.buscas : []}
        error={res.ok ? null : res.error}
        today={todayISO()}
      />
    </main>
  );
}
