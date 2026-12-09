"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";

import {
  contractCheck,
  type ContractCheck as Check,
} from "@/lib/enrollment/activesoft-actions";
import { DOCS, type TaskState } from "@/lib/enrollment/process";

type Tasks = Record<
  string,
  { state: TaskState; files?: { url: string; name: string }[] }
>;

const STATE_LABEL: Record<TaskState, string> = {
  feito: "entregue",
  na: "não se aplica",
  pendente: "pendente",
};

/**
 * Conferência da etapa Contrato (OpenSpec `lancamento-activesoft`): os 11
 * documentos com o arquivo de cada um, os dados obrigatórios do contrato e a %
 * de desconto como apoio à escolha do modelo. Depois, a extensão do Chrome
 * preenche o ActiveSoft e a secretaria confere e salva.
 */
export function ContractCheck({
  processId,
  familyId,
  tasks,
  transferPending,
}: {
  processId: string;
  familyId: string;
  tasks: Tasks;
  /** A família aceitou o prazo da transferência definitiva. */
  transferPending: boolean;
}) {
  const [c, setC] = useState<Check | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    contractCheck(processId)
      .then((r) => (r ? setC(r) : setError("Matrícula não encontrada.")))
      .catch(() => setError("Não foi possível conferir a matrícula."));
  }, [processId]);

  const docs = DOCS.map((d) => ({ ...d, ...(tasks[d.key] ?? { state: "pendente" as TaskState }) }));
  const missingDocs = docs.filter(
    (d) => d.state === "pendente" && !(d.key === "doc_historico" && transferPending),
  );
  const ready = c !== null && c.pendencias.length === 0 && missingDocs.length === 0;

  return (
    <div
      aria-label="Conferência para o contrato"
      className="mb-2 space-y-3 rounded-lg border border-outline-variant px-3 py-3 text-sm"
    >
      <p className="font-semibold">Conferência antes do contrato</p>
      <ol className="list-decimal space-y-0.5 pl-5 text-on-surface-variant">
        <li>Confira os documentos e os dados abaixo.</li>
        <li>
          No ActiveSoft (já logada), clique na extensão &ldquo;Preencher no
          ActiveSoft&rdquo; em cada tela: Novo aluno, responsáveis e Nova
          matrícula. Ela preenche; você confere e salva.
        </li>
        <li>
          No passo &ldquo;Plano de pagamento&rdquo;, escolha você o plano (a
          extensão não escolhe). Depois, em Turmas → Relatórios → Contratos,
          use a extensão de novo e gere o contrato indicado abaixo (com
          desconto acima de 30%, só o de descontos especiais).
        </li>
        <li>Marque &ldquo;Contrato emitido&rdquo; aqui embaixo.</li>
      </ol>

      <div>
        <p className="mb-1 font-medium">Documentos</p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {docs.map((d) => (
            <li key={d.key} className="min-w-0">
              <span
                className={
                  d.state === "pendente"
                    ? d.key === "doc_historico" && transferPending
                      ? "text-amber-800"
                      : "text-red-700"
                    : "text-on-surface-variant"
                }
              >
                {d.label}:{" "}
                {d.key === "doc_historico" && transferPending && d.state === "pendente"
                  ? "aguardando (prazo aceito)"
                  : STATE_LABEL[d.state]}
              </span>
              {d.files?.map((f) => (
                <a
                  key={f.url}
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-1 inline-flex items-center gap-0.5 text-xs text-primary underline"
                >
                  abrir <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ))}
            </li>
          ))}
        </ul>
      </div>

      {error && <p className="text-red-700">{error}</p>}
      {c && (
        <>
          {c.pendencias.length > 0 ? (
            <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              <p className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" /> O
                ActiveSoft não gera o contrato sem:
              </p>
              <ul className="list-disc pl-5">
                {c.pendencias.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              {familyId && (
                <a
                  href={`/novos-alunos/matriculas?familia=${familyId}&ficha=cadastro_matricula`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-semibold underline"
                >
                  Corrigir em &ldquo;Editar ficha&rdquo;
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          ) : (
            <p className="text-on-surface-variant">
              Responsável financeiro com e-mail e data de nascimento.
            </p>
          )}
          <p>
            <span className="font-medium">Modelo de contrato:</span> {c.modelo}.
            {c.plano && (
              <span className="block text-on-surface-variant">
                Negociado: {c.plano}. O plano de pagamento no ActiveSoft é
                escolha sua.
              </span>
            )}
          </p>
          {ready && (
            <p className="flex items-center gap-1.5 font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Tudo
              conferido: pode preencher o ActiveSoft.
            </p>
          )}
        </>
      )}
    </div>
  );
}
