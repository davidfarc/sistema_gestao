"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";

import {
  confirmDecisions,
  contractCheck,
  type ContractCheck as Check,
} from "@/lib/enrollment/activesoft-actions";
import type { DecisionState } from "@/lib/enrollment/activesoft-server";
import { TURMAS } from "@/lib/enrollment/form1";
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
  const load = useCallback(() => {
    contractCheck(processId)
      .then((r) => (r ? setC(r) : setError("Matrícula não encontrada.")))
      .catch(() => setError("Não foi possível conferir a matrícula."));
  }, [processId]);
  useEffect(load, [load]);

  const docs = DOCS.map((d) => ({ ...d, ...(tasks[d.key] ?? { state: "pendente" as TaskState }) }));
  const missingDocs = docs.filter(
    (d) => d.state === "pendente" && !(d.key === "doc_historico" && transferPending),
  );
  const dec = c?.decisoes ?? null;
  const decOk = Boolean(dec?.confirmadas && dec.diferencas.length === 0 && dec.confirmadas.plano);
  const ready =
    c !== null && c.pendencias.length === 0 && missingDocs.length === 0 && decOk;

  return (
    <div
      aria-label="Conferência para o contrato"
      className="mb-2 space-y-3 rounded-lg border border-outline-variant px-3 py-3 text-sm"
    >
      <p className="font-semibold">Conferência antes do contrato</p>
      <ol className="list-decimal space-y-0.5 pl-5 text-on-surface-variant">
        <li>
          Confira os documentos e os dados abaixo e clique em
          &ldquo;Confirmar decisões&rdquo; (turma, plano e contrato).
        </li>
        <li>
          No ActiveSoft (já logada), use a extensão &ldquo;Preencher no
          ActiveSoft&rdquo; no Novo aluno e nos responsáveis (você salva) e
          no passo 1 da Nova matrícula: ela preenche e avança sozinha até a
          Confirmação. Confira e clique em &ldquo;Confirmar&rdquo;.
        </li>
        <li>
          Em Turmas → Relatórios → Contratos, use a extensão de novo: ela
          deixa pronto o contrato indicado (acima de 30% de desconto, só o de
          descontos especiais). Confira e clique em &ldquo;Gerar
          contrato&rdquo;.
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
      {dec && <DecisionsBox processId={processId} d={dec} onSaved={load} />}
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

const sel = "w-full rounded-lg border border-neutral-300 px-2 py-1.5 text-sm";

/**
 * Decisões para o ActiveSoft (OpenSpec `decisoes-no-inicio-matricula`): o
 * sistema sugere turma, plano e contrato; a secretaria confirma (ou corrige)
 * antes do lançamento. Depois de "Contrato emitido", só leitura.
 */
function DecisionsBox({
  processId,
  d,
  onSaved,
}: {
  processId: string;
  d: DecisionState;
  onSaved: () => void;
}) {
  const s = d.sugestao;
  const conf = d.confirmadas;
  const [turma, setTurma] = useState(conf?.turma || s.turma);
  const [plano, setPlano] = useState(conf?.plano || s.plano);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    setTurma(d.confirmadas?.turma || d.sugestao.turma);
    setPlano(d.confirmadas?.plano || d.sugestao.plano);
  }, [d]);
  const changed = d.diferencas.length > 0;
  const ok = Boolean(conf && !changed && conf.plano);

  return (
    <div
      aria-label="Decisões para o ActiveSoft"
      className={
        "space-y-2 rounded-md border px-3 py-2 " +
        (ok ? "border-emerald-200 bg-emerald-50/40" : "border-amber-200 bg-amber-50/60")
      }
    >
      <p className="font-medium">Decisões para o ActiveSoft</p>
      {!d.negociacaoAceita && (
        <p className="text-amber-900">
          Falta a negociação aceita pela família: o Prime, o 12x/13x e o
          desconto vêm dela.
        </p>
      )}
      <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="text-on-surface-variant">Prime</dt>
        <dd>{s.primeTexto || "não informado na negociação"}</dd>
        <dt className="text-on-surface-variant">Negociação</dt>
        <dd>{s.opcao || "12x ou 13x não escolhido"}</dd>
        <dt className="text-on-surface-variant">Contrato</dt>
        <dd>{s.contrato}</dd>
        <dt className="text-on-surface-variant">Situação na turma</dt>
        <dd>Cursando (Ativo)</dd>
        <dt className="text-on-surface-variant">1ª presença</dt>
        <dd>
          {d.primeiroDia
            ? new Date(`${d.primeiroDia}T12:00:00`).toLocaleDateString("pt-BR")
            : `configure o 1º dia letivo de ${d.ano || "do ano"} em Configurações → Integrações`}
        </dd>
      </dl>
      {d.travado ? (
        <p>
          <span className="font-medium">Turma:</span> {conf?.turma || "—"} ·{" "}
          <span className="font-medium">Plano:</span> {conf?.plano || "—"}{" "}
          <span className="text-on-surface-variant">(contrato emitido: não muda mais)</span>
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              <span className="mb-0.5 block font-medium">Turma (com A/B)</span>
              <select value={turma} onChange={(e) => setTurma(e.target.value)} className={sel}>
                <option value="">Escolha</option>
                {TURMAS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-0.5 block font-medium">Plano de pagamento</span>
              <select value={plano} onChange={(e) => setPlano(e.target.value)} className={sel}>
                <option value="">Escolha</option>
                {d.planos.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>
          {s.planoMotivo && (
            <p className="text-amber-900">Plano não definido: {s.planoMotivo}.</p>
          )}
          {changed && (
            <div className="text-amber-900">
              <p className="font-medium">Mudou depois da confirmação:</p>
              <ul className="list-disc pl-5">
                {d.diferencas.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pending || !d.negociacaoAceita}
              onClick={() =>
                start(async () => {
                  setMsg("");
                  const r = await confirmDecisions(processId, { turma, plano }).catch(() => ({
                    ok: false as const,
                    error: "Não foi possível salvar agora.",
                  }));
                  if (!r.ok) setMsg(r.error);
                  else onSaved();
                })
              }
              className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {pending ? "Salvando…" : conf ? "Confirmar de novo" : "Confirmar decisões"}
            </button>
            {conf && d.em && (
              <span className="text-xs text-on-surface-variant">
                Confirmado por {d.por || "equipe"} em{" "}
                {new Date(d.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
              </span>
            )}
          </div>
          {msg && <p role="alert" className="text-red-700">{msg}</p>}
        </>
      )}
    </div>
  );
}
