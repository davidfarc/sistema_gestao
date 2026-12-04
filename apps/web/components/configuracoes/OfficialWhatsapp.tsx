"use client";

import {
  CheckCircle2,
  Clock3,
  RefreshCw,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";

import {
  createTemplate,
  deleteTemplate,
  loadOfficial,
  setFamilyQueue,
  setTemplateVariables,
  setUse,
  syncTemplates,
  testConnection,
  type TemplateRow,
} from "@/lib/meta/actions";
import {
  countVars,
  PURPOSES,
  SOURCES,
  type Purpose,
  type Source,
} from "@/lib/meta/purposes";

type Data = Awaited<ReturnType<typeof loadOfficial>>;

const STATUS: Record<
  string,
  { label: string; cls: string; Icon: typeof Clock3 }
> = {
  APPROVED: { label: "Aprovado", cls: "text-emerald-700", Icon: CheckCircle2 },
  PENDING: { label: "Em análise na Meta", cls: "text-amber-700", Icon: Clock3 },
  IN_APPEAL: { label: "Em recurso", cls: "text-amber-700", Icon: Clock3 },
  REJECTED: { label: "Recusado", cls: "text-red-700", Icon: XCircle },
  PAUSED: { label: "Pausado pela Meta", cls: "text-red-700", Icon: XCircle },
  DISABLED: { label: "Desativado", cls: "text-red-700", Icon: XCircle },
};

/** Configurações → WhatsApp oficial: templates da Meta e o que cada envio usa. */
export function OfficialWhatsapp() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [diag, setDiag] = useState<
    { label: string; ok: boolean; detail: string }[] | null
  >(null);

  async function test() {
    setBusy(true);
    setDiag(null);
    const r = await testConnection().catch(() => [
      { label: "Teste", ok: false, detail: "não foi possível testar" },
    ]);
    setBusy(false);
    setDiag(r);
  }

  const reload = () =>
    loadOfficial()
      .then(setData)
      .catch(() => setMsg({ ok: false, text: "Não foi possível carregar." }));
  useEffect(() => {
    // Ao abrir, busca na Meta a situação de cada template (aprovação sai em minutos).
    loadOfficial()
      .then((d) => {
        setData(d);
        if (d.configured)
          syncTemplates()
            .then((r) => (r.ok ? reload() : undefined))
            .catch(() => undefined);
      })
      .catch(() => setMsg({ ok: false, text: "Não foi possível carregar." }));
  }, []);

  async function sync() {
    setBusy(true);
    setMsg(null);
    const r = await syncTemplates().catch(() => ({
      ok: false as const,
      error: "falha",
    }));
    setBusy(false);
    setMsg(
      r.ok
        ? {
            ok: true,
            text: `Situação atualizada (${r.count} template(s) registrado(s) aqui encontrados na Meta).`,
          }
        : { ok: false, text: r.error },
    );
    reload();
  }

  if (!data) return <p className="mt-6 text-sm text-secondary">Carregando…</p>;

  return (
    <div className="mt-6 grid gap-8">
      <section className="grid gap-2">
        <h1 className="text-2xl text-primary">WhatsApp oficial (Meta)</h1>
        <p className="max-w-3xl text-sm text-secondary">
          Mensagens para famílias que ainda não falaram com a escola (fichas de
          matrícula, pesquisa pós-reunião) saem pelo número oficial, com textos
          aprovados pela Meta (templates). O link de cada família vai no botão
          da mensagem.
        </p>
        <p
          className={
            "text-sm " +
            (data.configured ? "text-emerald-700" : "text-amber-800")
          }
        >
          {data.configured
            ? `Conectado · conta ${data.wabaId} · número ${data.phoneId}`
            : "Falta o token da Meta (META_WA_TOKEN) no Cloudflare. Os templates podem ser escritos, mas não enviados para aprovação."}
        </p>
        {data.pending && <p className="text-sm text-red-700">{data.pending}</p>}
        <div>
          <button
            type="button"
            onClick={test}
            disabled={busy}
            className="inline-flex min-h-10 items-center rounded-lg border border-neutral-300 px-3 text-sm disabled:opacity-50"
          >
            Testar conexão
          </button>
        </div>
        {diag && (
          <ul className="grid max-w-3xl gap-1 rounded-lg border border-neutral-200 p-3 text-sm">
            {diag.map((d) => (
              <li key={d.label} className="break-words">
                <span aria-hidden="true">{d.ok ? "✅ " : "❌ "}</span>
                <span className="font-medium">{d.label}:</span>{" "}
                <span className="text-secondary">{d.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Uses data={data} onSaved={reload} />
      <FamilyQueue data={data} onSaved={reload} />

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg text-primary">Templates</h2>
          <button
            type="button"
            onClick={sync}
            disabled={busy || !data.configured}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-sm disabled:opacity-50"
          >
            <RefreshCw
              className={"h-4 w-4 " + (busy ? "animate-spin" : "")}
              aria-hidden="true"
            />{" "}
            Atualizar situação
          </button>
        </div>
        {msg && (
          <p
            className={
              "text-sm " + (msg.ok ? "text-emerald-700" : "text-red-700")
            }
          >
            {msg.text}
          </p>
        )}
        {data.templates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 p-6 text-center text-sm text-secondary">
            Nenhum template ainda. Crie o primeiro abaixo.
          </p>
        ) : (
          <ul className="grid gap-2">
            {data.templates.map((t) => (
              <TemplateItem
                key={`${t.id}:${t.variables.join(",")}`}
                t={t}
                onDeleted={reload}
              />
            ))}
          </ul>
        )}
      </section>

      <NewTemplate
        disabled={!data.configured}
        baseUrl={data.appUrl}
        onCreated={reload}
      />
    </div>
  );
}

function TemplateItem({
  t,
  onDeleted,
}: {
  t: TemplateRow;
  onDeleted: () => void;
}) {
  const [err, setErr] = useState<string | null>(null);
  const [vars, setVars] = useState<(Source | "")[]>(() =>
    Array.from(
      { length: countVars(t.body) ?? 0 },
      (_, i) => t.variables[i] ?? "",
    ),
  );
  const [saved, setSaved] = useState(false);
  async function pick(i: number, v: Source | "") {
    const next = vars.map((x, j) => (j === i ? v : x));
    setVars(next);
    setSaved(false);
    setErr(null);
    if (next.some((x) => !x)) return; // salva quando todas estiverem escolhidas
    const r = await setTemplateVariables(t.id, next as Source[]).catch(() => ({
      ok: false as const,
      error: "Não foi possível salvar.",
    }));
    if (r.ok) setSaved(true);
    else setErr(r.error);
  }
  async function remove() {
    if (
      !window.confirm(
        `Apagar o template "${t.name}" do sistema? Se algum envio usa ele, o envio fica sem template. Na Meta ele continua existindo.`,
      )
    )
      return;
    setErr(null);
    const r = await deleteTemplate(t.id).catch(() => ({
      ok: false as const,
      error: "falha",
    }));
    if (r.ok) onDeleted();
    else setErr(r.error);
  }
  const st = STATUS[t.status] ?? {
    label: t.status === "RASCUNHO" ? "Rascunho" : t.status,
    cls: "text-secondary",
    Icon: Clock3,
  };
  return (
    <li className="grid gap-1.5 rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-sm font-semibold text-primary">
          {t.name}
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            className={
              "inline-flex items-center gap-1 text-sm font-medium " + st.cls
            }
          >
            <st.Icon className="h-4 w-4" aria-hidden="true" /> {st.label}
          </span>
          <button
            type="button"
            onClick={remove}
            aria-label={`Apagar o template ${t.name}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-neutral-600 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Apagar
          </button>
        </span>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <p className="whitespace-pre-line text-sm text-neutral-800">{t.body}</p>
      {vars.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-surface-low px-3 py-2 text-sm">
          {vars.map((v, i) => (
            <label key={i} className="inline-flex items-center gap-1.5">
              <span className="font-mono font-semibold">{`{{${i + 1}}}`}</span>
              <span className="text-secondary">vem de</span>
              <select
                value={v}
                onChange={(e) => pick(i, e.target.value as Source | "")}
                className={
                  "rounded-md border bg-white px-2 py-1 " +
                  (v ? "border-neutral-300" : "border-amber-500")
                }
              >
                <option value="">escolha…</option>
                {(Object.keys(SOURCES) as Source[]).map((s) => (
                  <option key={s} value={s}>
                    {SOURCES[s].label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {vars.some((x) => !x) ? (
            <span className="text-xs text-amber-800">
              Escolha todas: sem isso o envio é recusado.
            </span>
          ) : (
            saved && <span className="text-xs text-emerald-700">Salvo.</span>
          )}
        </div>
      )}
      <p className="text-xs text-secondary">
        {t.category === "MARKETING" ? "Marketing" : "Utilidade"} · {t.language}
        {t.buttonText && ` · botão “${t.buttonText}”`}
        {t.purpose && ` · ${PURPOSES[t.purpose]?.label ?? t.purpose}`}
      </p>
      {t.rejectedReason && t.rejectedReason !== "NONE" && (
        <p className="text-sm text-red-700">
          Motivo da Meta: {t.rejectedReason}
        </p>
      )}
    </li>
  );
}

/** Liga e desliga o WhatsApp automático para a família (fila da matrícula). */
function FamilyQueue({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const q = data.familyQueue;
  return (
    <section className="grid max-w-3xl gap-2 rounded-xl border border-neutral-200 bg-white p-4 text-sm">
      <h2 className="text-lg text-primary">
        WhatsApp automático para a família
      </h2>
      <p className="text-secondary">
        Quando ligado, o sistema manda sozinho: o link da próxima ficha 30
        minutos depois de cada etapa (se a família não seguiu), um lembrete se a
        matrícula ficar parada 2 dias úteis (em horário comercial), o aviso de
        anamnese liberada quando o Contrato é marcado e a confirmação e os
        lembretes do agendamento (véspera às 18h, no dia às 7h e 1 hora antes).
        Cada envio precisa do seu template escolhido acima.
      </p>
      {!q ? (
        <p className="text-amber-800">Falta aplicar a migration 0085.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={
              q.enabled
                ? "font-semibold text-emerald-700"
                : "font-semibold text-neutral-600"
            }
          >
            {q.enabled
              ? `Ligado desde ${new Date(q.startedAt ?? "").toLocaleString("pt-BR", { timeZone: "America/Recife", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
              : "Desligado"}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (
                !q.enabled &&
                !confirm(
                  "Ligar o WhatsApp automático para as famílias? Só contam as etapas concluídas daqui em diante.",
                )
              )
                return;
              setBusy(true);
              const r = await setFamilyQueue(!q.enabled).catch(() => ({
                ok: false as const,
                error: "Erro.",
              }));
              setBusy(false);
              setErr(r.ok ? "" : r.error);
              onSaved();
            }}
            className={
              q.enabled
                ? "rounded-lg border border-neutral-300 px-3 py-1.5 font-semibold text-neutral-700"
                : "rounded-lg bg-primary px-3 py-1.5 font-semibold text-white"
            }
          >
            {q.enabled ? "Desligar" : "Ligar"}
          </button>
          {err && <span className="text-red-700">{err}</span>}
        </div>
      )}
    </section>
  );
}

function Uses({ data, onSaved }: { data: Data; onSaved: () => void }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-lg text-primary">O que cada envio usa</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {(Object.keys(PURPOSES) as Purpose[]).map((p) => {
          const current = data.uses[p] ?? "";
          const tpl = data.templates.find((t) => t.id === current);
          return (
            <label
              key={p}
              className="grid min-w-0 gap-1.5 rounded-xl border border-neutral-200 bg-white p-4 text-sm"
            >
              <span className="font-medium text-neutral-900">
                {PURPOSES[p].label}
              </span>
              <select
                value={current}
                onChange={async (e) => {
                  const id = e.target.value || null;
                  const t = data.templates.find((x) => x.id === id);
                  // Template criado direto na Meta: assume as variáveis na ordem sugerida.
                  const vars =
                    t && t.variables.length === 0
                      ? PURPOSES[p].suggestion.variables.slice(
                          0,
                          countVars(t.body) ?? 0,
                        )
                      : undefined;
                  await setUse(p, id, vars);
                  onSaved();
                }}
                className="w-full min-w-0 truncate rounded-lg border border-neutral-300 bg-white px-3 py-2"
              >
                <option value="">
                  {p === "pesquisa_reuniao"
                    ? "Nenhum (envia pelo Luix)"
                    : "Nenhum"}
                </option>
                {data.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}{" "}
                    {t.status !== "APPROVED"
                      ? `(${STATUS[t.status]?.label ?? t.status})`
                      : ""}
                  </option>
                ))}
              </select>
              {tpl && tpl.status !== "APPROVED" && (
                <span className="text-xs text-amber-800">
                  Só envia depois da aprovação da Meta.
                </span>
              )}
            </label>
          );
        })}
      </div>
    </section>
  );
}

function NewTemplate({
  disabled,
  baseUrl,
  onCreated,
}: {
  disabled: boolean;
  baseUrl: string;
  onCreated: () => void;
}) {
  const [purpose, setPurpose] = useState<Purpose>("ficha_cadastro");
  const sug = PURPOSES[purpose].suggestion;
  const hasButton = Boolean(PURPOSES[purpose].path);
  const [name, setName] = useState("ficha_cadastro_matricula");
  const [category, setCategory] = useState<"UTILITY" | "MARKETING">("UTILITY");
  const [body, setBody] = useState(sug.body);
  const [vars, setVars] = useState<Source[]>(sug.variables);
  const [button, setButton] = useState(sug.button);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function pickPurpose(p: Purpose) {
    setPurpose(p);
    const s = PURPOSES[p].suggestion;
    setBody(s.body);
    setVars(s.variables);
    setButton(s.button);
    setName(
      p === "ficha_cadastro"
        ? "ficha_cadastro_matricula"
        : p === "ficha_estudante"
          ? "ficha_do_estudante"
          : "pesquisa_pos_reuniao",
    );
  }

  const n = countVars(body);
  const varList =
    n === null
      ? []
      : Array.from(
          { length: n },
          (_, i) => vars[i] ?? PURPOSES[purpose].sources[0]!,
        );
  const preview = body.replace(
    /\{\{(\d+)\}\}/g,
    (_, d) => SOURCES[varList[Number(d) - 1] ?? "escola"]?.example ?? "…",
  );

  return (
    <section className="grid gap-4 rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="text-lg text-primary">Novo template</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Para qual envio</span>
          <select
            value={purpose}
            onChange={(e) => pickPurpose(e.target.value as Purpose)}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2"
          >
            {(Object.keys(PURPOSES) as Purpose[]).map((p) => (
              <option key={p} value={p}>
                {PURPOSES[p].label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Categoria na Meta</span>
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as "UTILITY" | "MARKETING")
            }
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2"
          >
            <option value="UTILITY">
              Utilidade (avisos sobre um processo da família)
            </option>
            <option value="MARKETING">Marketing</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Nome (só minúsculas, números e _)</span>
          <input
            id="tpl-nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-mono"
          />
        </label>
        {hasButton && (
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">
              Texto do botão (até 25 caracteres)
            </span>
            <input
              id="tpl-botao"
              value={button}
              maxLength={25}
              onChange={(e) => setButton(e.target.value)}
              className="rounded-lg border border-neutral-300 px-3 py-2"
            />
          </label>
        )}
      </div>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Texto da mensagem: use {"{{1}}"}, {"{{2}}"}… onde entram os dados
        </span>
        <textarea
          id="tpl-texto"
          value={body}
          rows={4}
          maxLength={1000}
          onChange={(e) => setBody(e.target.value)}
          className="rounded-lg border border-neutral-300 px-3 py-2"
        />
      </label>
      {n === null ? (
        <p className="text-sm text-red-700">
          As variáveis precisam estar em sequência: {"{{1}}"}, {"{{2}}"},{" "}
          {"{{3}}"}…
        </p>
      ) : (
        n > 0 && (
          <div className="grid gap-2 sm:grid-cols-3">
            {varList.map((v, i) => (
              <label key={i} className="grid gap-1 text-sm">
                <span className="font-medium">{`{{${i + 1}}}`} vem de</span>
                <select
                  value={v}
                  onChange={(e) =>
                    setVars((old) => {
                      const next = [...varList];
                      next[i] = e.target.value as Source;
                      return next.length ? next : old;
                    })
                  }
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-2"
                >
                  {PURPOSES[purpose].sources.map((s) => (
                    <option key={s} value={s}>
                      {SOURCES[s].label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )
      )}
      <div className="grid gap-1 rounded-xl bg-[#e7f6e0] p-4 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-secondary">
          Prévia
        </span>
        <p className="whitespace-pre-line text-neutral-900">{preview}</p>
        {hasButton ? (
          <>
            <span className="mt-1 w-fit rounded-lg bg-white px-3 py-1.5 text-center font-medium text-[#0b7a55]">
              {button || "Botão"}
            </span>
            <span className="text-xs text-secondary">
              O botão abre o link único de cada família.
            </span>
            <span className="break-all text-xs text-secondary">
              Para quem criar o template na Meta: botão do tipo{" "}
              <b>Acessar o site</b>, URL <b>dinâmica</b>{" "}
              <code className="font-mono">{`${baseUrl}/${PURPOSES[purpose].path}/{{1}}`}</code>
              , idioma <b>Português (BR)</b>.
            </span>
          </>
        ) : (
          <span className="text-xs text-secondary">
            Sem botão. Idioma <b>Português (BR)</b>, categoria Utilidade.
          </span>
        )}
      </div>
      {msg && (
        <p
          className={
            "text-sm " + (msg.ok ? "text-emerald-700" : "text-red-700")
          }
        >
          {msg.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || disabled || n === null}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            const r = await createTemplate({
              purpose,
              name,
              category,
              body,
              variables: varList,
              buttonText: button,
            }).catch(() => ({ ok: false as const, error: "falha" }));
            setBusy(false);
            setMsg(
              r.ok
                ? {
                    ok: true,
                    text: "Enviado para aprovação da Meta. Em geral sai em minutos; clique em Atualizar situação.",
                  }
                : { ok: false, text: r.error },
            );
            if (r.ok) onCreated();
          }}
          className="inline-flex min-h-10 w-fit items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-white disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />{" "}
          {busy ? "Enviando…" : "Enviar para aprovação da Meta"}
        </button>
        <button
          type="button"
          disabled={busy || n === null}
          onClick={async () => {
            if (
              !window.confirm(
                `Registrar "${name}" como já aprovado na Meta? O nome, o idioma e o texto precisam ser IGUAIS ao template aprovado lá.`,
              )
            )
              return;
            setBusy(true);
            setMsg(null);
            const r = await createTemplate({
              purpose,
              name,
              category,
              body,
              variables: varList,
              buttonText: button,
              registerOnly: true,
            }).catch(() => ({ ok: false as const, error: "falha" }));
            setBusy(false);
            setMsg(
              r.ok
                ? {
                    ok: true,
                    text: "Registrado como aprovado. Escolha-o lá em cima, no envio correspondente.",
                  }
                : { ok: false, text: r.error },
            );
            if (r.ok) onCreated();
          }}
          className="inline-flex min-h-10 w-fit items-center rounded-lg border border-neutral-300 px-4 text-sm disabled:opacity-50"
        >
          Já aprovado na Meta: só registrar aqui
        </button>
      </div>
      <p className="text-xs text-secondary">
        A conta do WhatsApp é de um parceiro: se a Meta recusar a criação por
        aqui, peça ao parceiro para criar o template com os dados acima e,
        depois de aprovado, use “Já aprovado na Meta: só registrar aqui”.
      </p>
    </section>
  );
}
