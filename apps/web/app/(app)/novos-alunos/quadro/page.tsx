"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FolderOpen,
  Paperclip,
  FileText,
  Minus,
  Plus,
  X,
} from "lucide-react";

import NegotiationPanel from "@/components/enrollment/NegotiationPanel";
import { STAGES, type TaskState } from "@/lib/enrollment/process";
import {
  archiveProcess,
  listProcesses,
  moveProcess,
  processDetail,
  releaseFichas,
  setTask,
  type ProcessCard,
  type ProcessDetail,
} from "@/lib/enrollment/process-actions";

const fmt = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
      })
    : "";

export default function QuadroMatriculas() {
  const [cards, setCards] = useState<ProcessCard[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    listProcesses()
      .then((r) =>
        r.ok ? (setCards(r.cards), setError("")) : setError(r.error),
      )
      .catch(() => setError("Não foi possível carregar o quadro."));
  }, []);
  useEffect(load, [load]);

  if (error)
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        {error}
      </p>
    );
  if (!cards) return <p className="text-sm text-secondary">Carregando…</p>;

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? cards.filter((c) =>
        `${c.student} ${c.familyLabel} ${c.contact} ${c.turma}`
          .toLowerCase()
          .includes(needle),
      )
    : cards;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar aluno, família ou turma"
          aria-label="Buscar no quadro"
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-2"
        />
        <Link
          href="/novos-alunos/matriculas"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Nova matrícula
        </Link>
      </div>
      <p className="text-xs text-secondary">
        Cada aluno é um card. Ele anda sozinho quando a etapa fica completa;
        também dá para mover à mão. O que ficou para trás aparece em amarelo.
      </p>

      <div className="flex gap-3 overflow-x-auto pb-3">
        {STAGES.map((s) => {
          const list = shown.filter((c) => c.stage === s.id);
          return (
            <section
              key={s.id}
              aria-label={s.label}
              className="w-72 shrink-0 rounded-xl bg-surface-low p-2"
            >
              <h2 className="flex items-center justify-between px-1 pb-2 text-sm font-semibold text-primary">
                {s.label}{" "}
                <span className="rounded-full bg-white px-2 text-xs text-secondary">
                  {list.length}
                </span>
              </h2>
              <ul className="space-y-2">
                {list.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setOpen(c.id)}
                      className="w-full rounded-lg border border-black/5 bg-white p-3 text-left text-sm shadow-sm hover:border-primary"
                    >
                      <span className="block font-semibold">{c.student}</span>
                      <span className="block text-xs text-secondary">
                        {[c.turma, c.contact].filter(Boolean).join(" · ") ||
                          c.familyLabel}
                      </span>
                      <span className="mt-2 flex flex-wrap gap-1 text-[11px]">
                        <Badge ok={!!c.submitted.cadastro_matricula}>
                          Ficha 1
                        </Badge>
                        <Badge ok={!!c.submitted.ficha_estudante}>
                          Ficha 2
                        </Badge>
                        <Badge ok={c.docs.done === c.docs.total}>
                          Docs {c.docs.done}/{c.docs.total}
                        </Badge>
                      </span>
                      {c.pending.length > 0 && (
                        <span className="mt-2 flex items-center gap-1 text-xs font-medium text-amber-800">
                          <AlertTriangle
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />{" "}
                          {c.pending.length} pendência
                          {c.pending.length > 1 ? "s" : ""} de etapas anteriores
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {open && (
        <Detail id={open} onClose={() => setOpen(null)} onChanged={load} />
      )}
    </div>
  );
}

function Badge({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span
      className={
        ok
          ? "rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800"
          : "rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600"
      }
    >
      {children}
    </span>
  );
}

function Detail({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [d, setD] = useState<ProcessDetail | null>(null);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const reload = useCallback(() => {
    processDetail(id)
      .then(setD)
      .catch(() => setMsg("Não foi possível abrir."));
  }, [id]);
  useEffect(reload, [reload]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/30"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Card da matrícula"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-primary">
              {d?.student ?? "…"}
            </h2>
            {d && (
              <p className="text-sm text-secondary">
                {[d.turma, d.familyLabel].filter(Boolean).join(" · ")}
              </p>
            )}
            {d && (d.contact || d.phone) && (
              <p className="text-sm text-secondary">
                {[d.contact, d.phone].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1 text-secondary hover:bg-surface-low"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {d && (
          <>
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
              {d.token && (
                <>
                  <a
                    href={`/matricula/${d.token}?equipe=1`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" /> Ficha 1{" "}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <a
                    href={`/matricula/${d.token}/estudante?equipe=1`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" /> Ficha 2{" "}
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
                <FolderOpen className="h-4 w-4" aria-hidden="true" /> Pasta do
                aluno no Google Drive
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
                          Documentos resolvidos: as fichas já estão liberadas
                          para a família.
                        </p>
                      ) : d.released.on ? (
                        <p>
                          Fichas liberadas sem esperar os documentos
                          {d.released.by ? ` por ${d.released.by}` : ""}
                          {d.released.at
                            ? ` em ${fmt(d.released.at)}`
                            : ""}.{" "}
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
                            A família só vê as fichas depois de resolver todos
                            os documentos.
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
                                st.state === "na"
                                  ? "text-secondary line-through"
                                  : ""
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
                                      st.state === "feito"
                                        ? "pendente"
                                        : "feito",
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
                                  <Minus
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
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

            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (
                  confirm(
                    `Arquivar o card de ${d.student}? Ele sai do quadro; as fichas continuam guardadas.`,
                  )
                )
                  act(async () => {
                    const r = await archiveProcess(d.id);
                    if (r.ok) onClose();
                    return r;
                  });
              }}
              className="mt-6 min-h-10 rounded-lg border border-neutral-300 px-4 text-sm"
            >
              Arquivar card
            </button>
          </>
        )}
      </aside>
    </div>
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
