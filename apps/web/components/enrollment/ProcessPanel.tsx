"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  Check,
  ExternalLink,
  FolderOpen,
  Paperclip,
  FileText,
  Minus,
} from "lucide-react";

import { ContractCheck } from "@/components/enrollment/ContractCheck";
import NegotiationPanel from "@/components/enrollment/NegotiationPanel";
import { ProcessAnamnese } from "@/components/enrollment/ProcessAnamnese";
import { STAGES, type TaskState } from "@/lib/enrollment/process";
import {
  moveProcess,
  processDetail,
  releaseFichas,
  setTask,
  type ProcessDetail,
} from "@/lib/enrollment/process-actions";

const fmt = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
      })
    : "";

/**
 * Painel da matrícula dentro do card do pipeline "Matrículas": etapa, fichas,
 * pasta do Drive, negociação, documentos e tarefas de cada etapa.
 */
export function ProcessPanel({
  id,
  onChanged,
}: {
  id: string;
  onChanged: () => void;
}) {
  const [d, setD] = useState<ProcessDetail | null>(null);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const reload = useCallback(() => {
    processDetail(id)
      .then(setD)
      .catch(() => setMsg("Não foi possível abrir a matrícula."));
  }, [id]);
  useEffect(reload, [reload]);

  const act = (
    fn: () => Promise<{ ok: boolean; error?: string; stage?: string }>,
  ) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setMsg(r.error ?? "Erro.");
      else {
        setMsg(
          r.stage && d && r.stage !== d.stage
            ? `Card movido para ${STAGES.find((s) => s.id === r.stage)?.label}.`
            : "",
        );
        reload();
        onChanged();
      }
    });

  if (!d) return msg ? <p className="text-sm text-secondary">{msg}</p> : null;
  return (
    <section
      aria-label="Matrícula"
      className="rounded-lg border border-outline-variant p-4"
    >
      <h2 className="mb-1 text-base font-semibold text-primary">Matrícula</h2>
      {d.ageAlert && (
        <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          ⚠ {d.ageAlert}. Só um aviso: confira se a turma foi escolhida de
          propósito.
        </p>
      )}
      <p className="mb-3 text-sm text-secondary">
        {[d.student, d.turma, d.familyLabel].filter(Boolean).join(" · ")}
        {(d.contact || d.phone) && (
          <span className="block">
            {[d.contact, d.phone].filter(Boolean).join(" · ")}
          </span>
        )}
      </p>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Etapa</span>
          <select
            value={d.stage}
            disabled={pending}
            onChange={(e) => act(() => moveProcess(d.id, e.target.value))}
            className="rounded-lg border border-neutral-300 px-3 py-2"
          >
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {d.familyId && (
          <>
            {/* Só leitura: a edição fica no "Editar ficha" de Novos alunos → Matrículas. */}
            <a
              href={`/novos-alunos/matriculas?familia=${d.familyId}&ficha=cadastro_matricula`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm"
            >
              <FileText className="h-4 w-4" aria-hidden="true" /> Ver Ficha 1{" "}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={`/novos-alunos/matriculas?familia=${d.familyId}&ficha=ficha_estudante`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm"
            >
              <FileText className="h-4 w-4" aria-hidden="true" /> Ver Ficha 2{" "}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </>
        )}
      </div>
      {d.folderUrl && (
        <a
          href={d.folderUrl}
          target="_blank"
          rel="noreferrer"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-primary underline"
        >
          <FolderOpen className="h-4 w-4" aria-hidden="true" /> Pasta do aluno
          no Google Drive
        </a>
      )}
      {msg && (
        <p
          role="status"
          className="mb-3 rounded-lg bg-surface-low px-3 py-2 text-sm"
        >
          {msg}
        </p>
      )}

      <div className="space-y-4">
        {STAGES.filter((s) => s.tasks.length > 0).map((s) => (
          <section key={s.id}>
            <h3 className="mb-1.5 text-sm font-semibold text-primary">
              {s.label}
              {s.id === d.stage && (
                <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[11px] text-white">
                  etapa atual
                </span>
              )}
            </h3>
            {s.id === "documentos" && (
              <div className="mb-2 rounded-lg border border-outline-variant px-3 py-2 text-sm">
                {d.released.auto ? (
                  <p className="text-on-surface-variant">
                    Documentos resolvidos: as fichas já estão liberadas para a
                    família (depois do aceite da negociação, se houver).
                  </p>
                ) : d.released.on ? (
                  <p>
                    Fichas liberadas sem esperar os documentos
                    {d.released.by ? ` por ${d.released.by}` : ""}
                    {d.released.at ? ` em ${fmt(d.released.at)}` : ""}.{" "}
                    <button
                      type="button"
                      className="font-semibold text-primary underline"
                      onClick={async () => {
                        await releaseFichas(d.id, false);
                        reload();
                        onChanged();
                      }}
                    >
                      Desfazer
                    </button>
                  </p>
                ) : (
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-on-surface-variant">
                      A família só vê as fichas depois de resolver todos os
                      documentos (e de aceitar a negociação, se houver).
                    </span>
                    <button
                      type="button"
                      className="rounded-lg border border-primary px-2.5 py-1 font-semibold text-primary"
                      onClick={async () => {
                        const r = await releaseFichas(d.id, true);
                        if (!r.ok) setMsg(r.error ?? "Erro.");
                        reload();
                        onChanged();
                      }}
                    >
                      Liberar fichas sem esperar os documentos
                    </button>
                  </p>
                )}
              </div>
            )}
            {(s.id === "documentos" || s.id === "transferencia") &&
              d.transfer && (
                <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  A família declarou em {fmt(d.transfer.at)} que a transferência
                  definitiva ainda não foi emitida pela escola anterior. Prazo
                  de entrega: até {d.transfer.deadline}.
                  {d.tasks.doc_historico?.state === "pendente"
                    ? " Cobranças automáticas por WhatsApp 26 e 4 dias antes do prazo."
                    : ""}
                </p>
              )}
            {s.id === "contrato" && d.stage === "contrato" && (
              <ContractCheck
                processId={d.id}
                familyId={d.familyId}
                tasks={d.tasks}
                transferPending={Boolean(d.transfer)}
              />
            )}
            {s.id === "anamnese" && (
              <ProcessAnamnese
                processId={d.id}
                onChanged={() => {
                  reload();
                  onChanged();
                }}
              />
            )}
            {s.id === "negociacao" && (
              <div className="mb-2">
                <NegotiationPanel
                  processId={d.id}
                  onChanged={() => {
                    reload();
                    onChanged();
                  }}
                />
              </div>
            )}
            <ul className="space-y-1">
              {s.tasks.map((t) => {
                const st = d.tasks[t.key] ?? {
                  state: "pendente" as TaskState,
                };
                return (
                  <li
                    key={t.key}
                    className="flex items-start justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                  >
                    <span className="min-w-0">
                      <span
                        className={
                          st.state === "na" ? "text-secondary line-through" : ""
                        }
                      >
                        {t.label}
                      </span>
                      {t.hint && (
                        <span className="block text-xs text-secondary">
                          {t.hint}
                        </span>
                      )}
                      {st.state !== "pendente" && (st.by || st.at) && (
                        <span className="block text-xs text-secondary">
                          {st.state === "na" ? "Não se aplica" : "Feito"}
                          {st.by ? ` por ${st.by}` : ""}
                          {st.at ? ` em ${fmt(st.at)}` : ""}
                        </span>
                      )}
                      {st.files?.map((f) => (
                        <a
                          key={f.url}
                          href={f.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-xs text-primary underline"
                        >
                          {f.name}
                        </a>
                      ))}
                    </span>
                    {t.auto ? (
                      <StateTag state={st.state} />
                    ) : (
                      <span className="flex shrink-0 gap-1">
                        <TaskButton
                          label="Feito"
                          active={st.state === "feito"}
                          disabled={pending}
                          onClick={() =>
                            act(() =>
                              setTask(
                                d.id,
                                t.key,
                                st.state === "feito" ? "pendente" : "feito",
                              ),
                            )
                          }
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </TaskButton>
                        {t.doc && (
                          <UploadButton
                            processId={d.id}
                            task={t.key}
                            label={t.label}
                            onDone={(m) => {
                              setMsg(m);
                              reload();
                              onChanged();
                            }}
                          />
                        )}
                        {t.optional && (
                          <TaskButton
                            label="Não se aplica"
                            active={st.state === "na"}
                            disabled={pending}
                            onClick={() =>
                              act(() =>
                                setTask(
                                  d.id,
                                  t.key,
                                  st.state === "na" ? "pendente" : "na",
                                ),
                              )
                            }
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </TaskButton>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function StateTag({ state }: { state: TaskState }) {
  return state === "feito" ? (
    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
      enviada
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
      aguardando a família
    </span>
  );
}

function TaskButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={
        active
          ? "rounded-lg bg-primary p-1.5 text-white"
          : "rounded-lg border border-neutral-300 p-1.5 text-secondary hover:text-primary"
      }
    >
      {children}
    </button>
  );
}

function UploadButton({
  processId,
  task,
  label,
  onDone,
}: {
  processId: string;
  task: string;
  label: string;
  onDone: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <label
      title="Anexar ao Google Drive"
      className={
        busy
          ? "cursor-wait rounded-lg border border-neutral-300 p-1.5 text-secondary opacity-50"
          : "cursor-pointer rounded-lg border border-neutral-300 p-1.5 text-secondary hover:text-primary"
      }
    >
      <Paperclip className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">Anexar {label}</span>
      <input
        type="file"
        accept="application/pdf,image/*"
        className="sr-only"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          const fd = new FormData();
          fd.set("process", processId);
          fd.set("task", task);
          fd.set("file", file);
          const r: { ok?: boolean; error?: string } = await fetch(
            "/api/matricula/documento",
            {
              method: "POST",
              body: fd,
            },
          )
            .then((x) => x.json() as Promise<{ ok?: boolean; error?: string }>)
            .catch(() => ({
              error: "Não foi possível enviar. Tente de novo.",
            }));
          setBusy(false);
          onDone(
            r.ok
              ? `${label}: enviado para a pasta do aluno no Drive.`
              : (r.error ?? "Erro ao enviar."),
          );
        }}
      />
    </label>
  );
}
