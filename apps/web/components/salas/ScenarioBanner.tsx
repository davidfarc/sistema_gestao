"use client";

import { FlaskConical } from "lucide-react";

import { useSalasControls } from "@/lib/salas/SalasContext";

// Faixa que aparece em TODAS as abas da Gestão de Vila quando a pessoa está
// fora do Real. Sem ela, nas abas Equipe e Alunos não dava para saber se a
// mudança ia para o cenário ou para a escola de verdade.
export default function ScenarioBanner() {
  const { scenario, scenarioMeta, setScenario } = useSalasControls();
  if (scenario !== "simulated") return null;
  return (
    <div
      role="status"
      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-sm text-warning"
    >
      <span className="flex items-center gap-2">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
        {scenarioMeta ? (
          <span>
            Você está no cenário <strong>{scenarioMeta.name}</strong>, de <strong>{scenarioMeta.year}</strong>. O que
            mudar aqui <strong>fica salvo neste cenário</strong> e aparece para toda a gestão. O{" "}
            <strong>Real não muda</strong>.
          </span>
        ) : (
          <span>
            Você está em <strong>Cenário Simulado</strong>. As alterações ficam só na sua tela e{" "}
            <strong>não são salvas</strong>.
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={() => void setScenario("real")}
        className="rounded-md border border-warning/40 bg-surface-lowest px-2.5 py-1 text-xs font-bold text-warning hover:bg-warning/10"
      >
        Voltar ao Real
      </button>
    </div>
  );
}
