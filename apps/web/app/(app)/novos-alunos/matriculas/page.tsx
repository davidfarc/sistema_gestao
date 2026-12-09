"use client";

import { useRouter } from "next/navigation";

import { NewEnrollmentForm } from "@/components/enrollment/NewEnrollmentForm";
import { Check, Copy, Download, FileText, Link2, MessageCircle, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { FORM1 } from "@/lib/enrollment/form1";
import { FORM2 } from "@/lib/enrollment/form2";
import { ageVsTurma } from "@/lib/enrollment/age";
import { FORM_PATH, FORMS, formAnswers } from "@/lib/enrollment/forms";
import { visible, type Answers, type FormDef } from "@/lib/enrollment/schema";
import { sendEnrollmentLink } from "@/lib/meta/actions";
import {
  canDeleteEnrollment,
  deleteEnrollment,
  familyDetail,
  familyHistory,
  familyLink,
  listFamilies,
  type FamilyDetail,
  type FamilyRow,
  type HistoryRow,
} from "@/lib/enrollment/staff";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Recife" });

/**
 * Matrículas (Novos alunos): a equipe cria o link da família, já com
 * os dados da anamnese, envia pelo WhatsApp ou e-mail, acompanha quem enviou e
 * baixa os dados para lançar no ActiveSoft.
 */
export default function MatriculasPage() {
  const [rows, setRows] = useState<FamilyRow[] | null>(null);
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archived, setArchived] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  // Link do card ("Ver Ficha 1/2"): abre já na família e na ficha, só leitura.
  const [startForm, setStartForm] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const fam = q.get("familia");
    if (fam) {
      setOpenId(fam);
      setStartForm(q.get("ficha"));
    }
  }, []);

  const reload = (arch = archived) =>
    listFamilies(arch)
      .then(setRows)
      .catch(() => setError("Não foi possível carregar. Se a função é nova, falta aplicar a migration 0072."));
  useEffect(() => {
    reload(archived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archived]);
  useEffect(() => {
    canDeleteEnrollment().then(setCanDelete).catch(() => undefined);
  }, []);

  async function remove(childId: string, name: string) {
    if (
      !confirm(
        `Excluir a matrícula de ${name || "este aluno"}? Apaga o card, a negociação, as tarefas e as fichas dele (a família também, se não tiver outro filho). Os arquivos no Google Drive ficam. Não dá para desfazer.`,
      )
    )
      return;
    const r = await deleteEnrollment(childId).catch(() => ({ ok: false as const, error: "Erro ao excluir." }));
    if (!r.ok) setError(r.error);
    else {
      setOpenId(null);
      reload();
    }
  }

  return (
    <div className="mt-6 grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl text-primary">Matrículas</h1>
          <p className="text-sm text-secondary">
            Cada matrícula é um aluno, com card no pipeline Matrículas (Quadros). Irmãos dividem o mesmo link da família.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-high"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Nova matrícula
        </button>
      </div>

      {creating && (
        <NewEnrollmentForm
          onCancel={() => setCreating(false)}
          onCreated={(r) => {
            setCreating(false);
            if (r.cardId) router.push(`/card/${r.cardId}`);
            else {
              setOpenId(r.familyId);
              reload();
            }
          }}
        />
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}

      <label className="inline-flex w-fit items-center gap-2 text-sm text-secondary">
        <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
        Ver arquivados (cards arquivados no pipeline Matrículas)
      </label>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-secondary">
              <th className="px-4 py-3">Família</th>
              <th className="px-4 py-3">Filhos</th>
              <th className="px-4 py-3">Criada</th>
              <th className="px-4 py-3">Link vale até</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-secondary">Carregando…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-secondary">{archived ? "Nenhuma matrícula arquivada." : "Nenhuma matrícula criada ainda."}</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-neutral-100 last:border-0">
                  <td className="px-4 py-3 font-medium text-primary">{r.label}</td>
                  <td className="px-4 py-3">
                    <ul className="grid gap-0.5">
                      {r.children.map((c) => (
                        <li key={c.id} className="flex items-center gap-1.5">
                          {[FORM1, FORM2].map((fm, n) => (
                            <span
                              key={fm.id}
                              title={`Ficha ${n + 1}: ${c.submitted[fm.id] ? "enviada" : "pendente"}`}
                              className={
                                "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-semibold " +
                                (c.submitted[fm.id] ? "bg-emerald-100 text-emerald-800" : "border border-neutral-300 text-neutral-500")
                              }
                            >
                              {n + 1}
                            </span>
                          ))}
                          {c.name || "Sem nome"} {c.turma && <span className="text-secondary">({c.turma})</span>}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => remove(c.id, c.name)}
                              title="Excluir matrícula (só administrador)"
                              aria-label={`Excluir a matrícula de ${c.name || "aluno sem nome"}`}
                              className="ml-1 rounded p-1 text-neutral-500 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-secondary">{fmt(r.createdAt)}</td>
                  <td className={"px-4 py-3 tabular-nums " + (Date.parse(r.expiresAt) < Date.now() ? "text-red-700" : "text-secondary")}>
                    {fmt(r.expiresAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => setOpenId(openId === r.id ? null : r.id)} className="text-sm font-medium text-primary hover:underline">
                      {openId === r.id ? "Fechar" : "Abrir"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {openId && <Detail familyId={openId} startForm={startForm} onChanged={() => reload()} />}
    </div>
  );
}

function Detail({ familyId, startForm, onChanged }: { familyId: string; startForm?: string | null; onChanged: () => void }) {
  const [d, setD] = useState<FamilyDetail | null>(null);
  const [link, setLink] = useState<{ link: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [wa, setWa] = useState<{ busy: boolean; msg?: { ok: boolean; text: string } }>({ busy: false });
  const [formId, setFormId] = useState<string>(startForm && FORMS[startForm] ? startForm : FORM1.id);
  const form = FORMS[formId] ?? FORM1;
  const formLink = link ? `${link.link}${FORM_PATH[formId] ?? ""}` : "";

  useEffect(() => {
    setD(null);
    familyDetail(familyId).then(setD);
    familyLink(familyId).then((r) => r.ok && setLink(r));
  }, [familyId]);

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(formLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copie o link:", formLink);
    }
  }

  useEffect(() => {
    if (d && startForm) document.getElementById("detalhe-familia")?.scrollIntoView({ block: "start" });
  }, [d, startForm]);

  if (!d) return <p className="text-sm text-secondary">Carregando…</p>;

  return (
    <section id="detalhe-familia" className="grid gap-5 rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg text-primary">{d.label}</h2>
        <div role="tablist" aria-label="Ficha" className="flex rounded-lg border border-neutral-300 p-0.5 text-sm">
          {[FORM1, FORM2].map((fm, n) => (
            <button
              key={fm.id}
              type="button"
              role="tab"
              aria-selected={formId === fm.id}
              onClick={() => {
                setFormId(fm.id);
                setWa({ busy: false });
              }}
              className={"min-h-9 rounded-md px-3 font-medium " + (formId === fm.id ? "bg-primary text-white" : "text-neutral-700")}
            >
              Ficha {n + 1} · {n === 0 ? "Estudante" : "Saúde e Rotina"}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {link && (
            <a
              href={`${formLink}?equipe=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" /> Editar ficha
            </a>
          )}
          <button type="button" onClick={copy} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm">
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? "Copiado" : "Copiar link desta ficha"}
          </button>
          <button
            type="button"
            onClick={async () => {
              const r = await familyLink(familyId, true);
              if (r.ok) setLink(r);
              onChanged();
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Renovar prazo (30 dias)
          </button>
          <button
            type="button"
            disabled={wa.busy}
            onClick={async () => {
              setWa({ busy: true });
              const r = await sendEnrollmentLink(familyId, formId as "cadastro_matricula" | "ficha_estudante").catch(() => ({ ok: false as const, error: "Não foi possível enviar." }));
              setWa({ busy: false, msg: r.ok ? { ok: true, text: `Aceito pela Meta para ${r.to}. Se não chegar em alguns minutos, confira se esse é o WhatsApp da família.` } : { ok: false, text: r.error } });
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> {wa.busy ? "Enviando…" : "Enviar pelo WhatsApp"}
          </button>
          <a href={`/api/matricula/export?familia=${familyId}&ficha=${formId}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm">
            <Download className="h-4 w-4" aria-hidden="true" /> Baixar dados (JSON)
          </a>
        </div>
      </div>
      {wa.msg && <p className={"text-sm " + (wa.msg.ok ? "text-emerald-700" : "text-red-700")}>{wa.msg.text}</p>}
      {link && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-secondary">
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Link válido até {fmt(link.expiresAt)}. Envie só para a própria família: quem tiver o link
          vê e altera a ficha.
        </p>
      )}

      {d.children.map((c, i) => {
        const f1 = c.allData.cadastro_matricula ?? {};
        const age = ageVsTurma(f1.aluno_nascimento, f1.turma, f1.ano_letivo);
        return (
          <div key={`${formId}-${c.id}`} className="grid gap-2">
            {age && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">⚠ Filho {i + 1}: {age}. Só um aviso: confira se a turma foi escolhida de propósito.</p>}
            <ChildAnswers
              title={`Filho ${i + 1}`}
              form={form}
              answers={formAnswers(formId, d.family, c.allData)}
              submittedAt={c.submitted[formId]}
              docs={d.docs}
            />
          </div>
        );
      })}
      <History familyId={familyId} />
    </section>
  );
}

function ChildAnswers({
  title,
  form,
  answers,
  submittedAt,
  docs,
}: {
  title: string;
  form: FormDef;
  answers: Answers;
  submittedAt?: string;
  docs: FamilyDetail["docs"];
}) {
  const name = typeof answers.aluno_nome === "string" && answers.aluno_nome ? answers.aluno_nome : title;
  const show = (v: Answers[string]) => (Array.isArray(v) ? v.join(", ") : v === true ? "Sim" : v === false ? "Não" : (v ?? ""));
  return (
    <details className="rounded-lg border border-neutral-200" open={!!submittedAt}>
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-primary">
        {name} · {submittedAt ? `enviada em ${fmt(submittedAt)}` : "ainda não enviada (o que já foi preenchido aparece abaixo)"}
      </summary>
      <div className="grid gap-4 px-4 pb-4">
        {form.sections.map((s) => {
          const items = s.fields.filter((f) => f.type !== "info" && visible(f, answers) && show(answers[f.id]) !== "");
          if (!items.length) return null;
          return (
            <div key={s.id} className="grid gap-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">{s.title.pt}</h3>
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                {items.map((f) => {
                  const v = answers[f.id];
                  const doc = f.type === "file" && typeof v === "string" ? docs[v] : undefined;
                  return (
                    <div key={f.id} className="contents">
                      <dt className="text-secondary">{f.label.pt}</dt>
                      <dd className="min-w-0 break-words">
                        {doc ? (
                          <a href={doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline">
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" /> {doc.name}
                          </a>
                        ) : (
                          show(v)
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          );
        })}
      </div>
    </details>
  );
}

const ACTION: Record<HistoryRow["action"], string> = {
  criacao: "criou a ficha",
  edicao: "editou",
  envio: "enviou a ficha",
  novo_filho: "adicionou um filho",
};

/** Histórico de edições: quem, quando e quais campos (só os nomes, sem os valores). */
function History({ familyId }: { familyId: string }) {
  const [rows, setRows] = useState<HistoryRow[] | null | undefined>(undefined);
  const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Recife", dateStyle: "short", timeStyle: "short" });
  return (
    <details
      className="rounded-lg border border-neutral-200"
      onToggle={(e) => {
        if ((e.target as HTMLDetailsElement).open) familyHistory(familyId).then(setRows).catch(() => setRows(null));
      }}
    >
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-primary">Histórico de edições</summary>
      <div className="px-4 pb-4 text-sm">
        {rows === undefined ? (
          <p className="text-secondary">Carregando…</p>
        ) : rows === null ? (
          <p className="text-red-700">Histórico indisponível (falta aplicar a migration 0076).</p>
        ) : rows.length === 0 ? (
          <p className="text-secondary">Nenhuma edição registrada ainda.</p>
        ) : (
          <ul className="grid gap-2">
            {rows.map((r, i) => (
              <li key={i} className="grid gap-0.5 border-b border-neutral-100 pb-2 last:border-0">
                <span>
                  <strong>{r.who}</strong> {ACTION[r.action]} · {r.form} · {r.child}
                </span>
                <span className="text-xs text-secondary">
                  {r.startedAt !== r.at ? `${when(r.startedAt)} até ${when(r.at)}` : when(r.at)}
                </span>
                {r.fields.length > 0 && <span className="text-xs text-neutral-700">Campos: {r.fields.join(" · ")}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
