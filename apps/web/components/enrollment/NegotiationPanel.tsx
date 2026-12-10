"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Copy, FileText, Send } from "lucide-react";

import GuardianPicker from "@/components/guardians/GuardianPicker";
import { TURMAS } from "@/lib/enrollment/form1";
import {
  allowsSpecial,
  PRIME_DAYS,
  primeDays,
  primeFixedDays,
} from "@/lib/enrollment/prime";
import {
  FILHOS,
  PAGAMENTOS,
  PRIMES,
  brl,
  negotiationSummary,
  parseMoney,
  schoolYears,
  type NegotiationData,
} from "@/lib/enrollment/negotiation";
import {
  getNegotiation,
  regenerateNegotiationPdf,
  saveNegotiation,
  sendNegotiation,
  type NegotiationView,
} from "@/lib/enrollment/negotiation-actions";

const STATUS: Record<NegotiationView["status"], string> = {
  rascunho: "Rascunho (ainda não enviada)",
  enviada: "Enviada, aguardando o aceite da família",
  aceita: "Aceita",
  cancelada: "Substituída",
};
const input = "w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm";
const MONEY = [
  "valor_12x",
  "valor_13x",
  "valor_pagamento",
  "prime_valor",
] as const;
type Money = (typeof MONEY)[number];

/** Ficha de negociação dentro do card do Quadro de Matrículas. */
export default function NegotiationPanel({
  processId,
  onChanged,
}: {
  processId: string;
  onChanged: () => void;
}) {
  const [state, setState] = useState<Awaited<
    ReturnType<typeof getNegotiation>
  > | null>(null);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const load = useCallback(() => {
    getNegotiation(processId)
      .then(setState)
      .catch(() =>
        setState({ ok: false, error: "Não foi possível abrir a negociação." }),
      );
  }, [processId]);
  useEffect(load, [load]);

  if (!state)
    return <p className="text-sm text-secondary">Carregando a negociação…</p>;
  if (!state.ok) return <p className="text-sm text-amber-800">{state.error}</p>;
  const cur = state.current;

  if (editing)
    return (
      <NegotiationForm
        processId={processId}
        initial={state.draft}
        warnNewVersion={cur?.status === "enviada" || cur?.status === "aceita"}
        onCancel={() => setEditing(false)}
        onSaved={(m) => {
          setEditing(false);
          setMsg(m);
          load();
          onChanged();
        }}
      />
    );

  return (
    <div className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm">
      {!cur ? (
        <p className="text-secondary">Nenhuma ficha de negociação ainda.</p>
      ) : (
        <>
          <p>
            <strong>Versão {cur.version}:</strong> {STATUS[cur.status]}
            {cur.sentAt && cur.status === "enviada"
              ? ` (enviada em ${cur.sentAt})`
              : ""}
          </p>
          {cur.acceptance && (
            <p className="text-emerald-800">
              {cur.acceptance}
              {cur.acceptedAt ? ` em ${cur.acceptedAt}` : ""}.
            </p>
          )}
          <ul className="list-disc pl-5 text-secondary">
            {negotiationSummary(cur.data).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="min-h-9 rounded-lg border border-neutral-300 px-3"
        >
          {cur ? "Editar negociação" : "Preencher negociação"}
        </button>
        {cur && (cur.status === "rascunho" || cur.status === "enviada") && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await sendNegotiation(processId).catch(() => ({
                  ok: false as const,
                  error:
                    "Não foi possível concluir agora. Confira a conexão e tente de novo (se demorar, recarregue a página).",
                }));
                if (!r.ok) return setMsg(r.error);
                await navigator.clipboard
                  ?.writeText(r.link)
                  .catch(() => undefined);
                setMsg(
                  `${r.emailed ? `Enviada por e-mail para ${r.emailed}. ` : "Sem e-mail do responsável: mande o link pelo WhatsApp. "}Link copiado: ${r.link}${state.drive && !r.pdf ? ' (o PDF não foi gerado agora; use "Gerar PDF")' : ""}`,
                );
                load();
              })
            }
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 font-semibold text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />{" "}
            {cur.status === "enviada"
              ? "Reenviar à família"
              : "Enviar à família"}
          </button>
        )}
        {cur?.link && (
          <button
            type="button"
            onClick={() =>
              navigator.clipboard
                ?.writeText(cur.link)
                .then(() => setMsg("Link do aceite copiado."))
            }
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-300 px-3"
          >
            <Copy className="h-4 w-4" aria-hidden="true" /> Copiar link
          </button>
        )}
        {cur?.pdfUrl && (
          <a
            href={cur.pdfUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-300 px-3"
          >
            <FileText className="h-4 w-4" aria-hidden="true" /> PDF
          </a>
        )}
        {cur && state.drive && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await regenerateNegotiationPdf(processId).catch(
                  () => ({
                    ok: false as const,
                    error:
                      "Não foi possível concluir agora. Confira a conexão e tente de novo (se demorar, recarregue a página).",
                  }),
                );
                setMsg(
                  r.ok ? "PDF gerado na pasta do aluno." : (r.error ?? "Erro."),
                );
                load();
              })
            }
            className="min-h-9 rounded-lg border border-neutral-300 px-3"
          >
            Gerar PDF
          </button>
        )}
      </div>
      {msg && (
        <p role="status" className="break-all rounded bg-surface-low px-2 py-1">
          {msg}
        </p>
      )}
      {state.history.length > 0 && (
        <details className="text-xs text-secondary">
          <summary>Versões anteriores ({state.history.length})</summary>
          <ul className="mt-1 space-y-1">
            {state.history.map((h) => (
              <li key={h.id}>
                v{h.version}: {negotiationSummary(h.data).join(" · ")}
                {h.pdfUrl && (
                  <>
                    {" "}
                    <a
                      href={h.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      PDF
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function NegotiationForm({
  processId,
  initial,
  warnNewVersion,
  onCancel,
  onSaved,
}: {
  processId: string;
  initial: NegotiationData;
  warnNewVersion: boolean;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [d, setD] = useState<NegotiationData>(initial);
  const [money, setMoney] = useState<Record<Money, string>>(
    () =>
      Object.fromEntries(
        MONEY.map((k) => [
          k,
          initial[k] != null ? brl(initial[k]).replace(/^R\$\s?/, "") : "",
        ]),
      ) as Record<Money, string>,
  );
  const [discount, setDiscount] = useState(
    initial.desconto_mensalidade != null
      ? String(initial.desconto_mensalidade)
      : "",
  );
  const [error, setError] = useState("");
  const [saving, startSave] = useTransition();
  const years = schoolYears();
  const set = <K extends keyof NegotiationData>(k: K, v: NegotiationData[K]) =>
    setD({ ...d, [k]: v });
  const text = (
    k: keyof NegotiationData,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        value={String(d[k] ?? "")}
        onChange={(e) => set(k, e.target.value as never)}
        className={input}
        {...props}
      />
    </label>
  );
  const fixedDays = primeFixedDays(d.turma);
  const shownDays = primeDays(d.turma, d.prime_dias ?? [], Boolean(d.aluno_especial) && allowsSpecial(d.turma));
  const primeCount = Array.isArray(d.prime_dias) || d.aluno_especial ? shownDays.length : 0;
  const moneyField = (k: Money, label: string) => (
    <label className="text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        value={money[k]}
        onChange={(e) => setMoney({ ...money, [k]: e.target.value })}
        inputMode="decimal"
        placeholder="0,00"
        className={input}
      />
    </label>
  );

  return (
    <form
      className="space-y-3 rounded-lg border border-neutral-200 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        const values = Object.fromEntries(
          MONEY.map((k) => [k, parseMoney(money[k])]),
        ) as Record<Money, number | null>;
        const bad = MONEY.find((k) => money[k].trim() && values[k] == null);
        if (bad)
          return setError(
            "Há um valor em reais inválido. Use, por exemplo, 3.624,00.",
          );
        // Aceita "10", "10%", "10,5 %" (a equipe costuma digitar o símbolo).
        const pctText = discount.replace(/[%\s]/g, "").replace(",", ".");
        const pct = pctText ? Number(pctText) : null;
        if (pct != null && !(pct >= 0 && pct <= 100))
          return setError("Desconto na mensalidade: use um % entre 0 e 100.");
        startSave(async () => {
          // Um erro do servidor (sessão vencida, rede) não pode travar o
          // formulário: vira mensagem e o botão volta a funcionar.
          const r = await saveNegotiation(processId, {
            ...d,
            ...values,
            desconto_mensalidade: pct,
          }).catch(() => ({
            ok: false as const,
            error:
              "Não foi possível concluir agora. Confira a conexão e tente de novo (se demorar, recarregue a página).",
          }));
          if (!r.ok) return setError(r.error);
          onSaved(
            r.newVersion
              ? "Nova versão salva. Envie de novo para a família aceitar."
              : "Negociação salva.",
          );
        });
      }}
    >
      {warnNewVersion && (
        <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Esta negociação já foi enviada. Salvar cria uma versão nova (a atual
          fica no histórico) e a família precisa aceitar de novo. Até o novo
          aceite, os documentos e as fichas ficam travados no link da família.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Ano letivo</span>
          <select
            value={d.ano}
            onChange={(e) => set("ano", e.target.value)}
            className={input}
          >
            <option value="">Escolha</option>
            {Array.from(new Set([...years.options, d.ano].filter(Boolean))).map(
              (y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Turma</span>
          <select
            value={d.turma}
            onChange={(e) => set("turma", e.target.value)}
            className={input}
          >
            <option value="">Escolha</option>
            {Array.from(new Set([...TURMAS, d.turma].filter(Boolean))).map(
              (t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ),
            )}
          </select>
        </label>
        <div className="sm:col-span-2">{text("aluno", "Aluno(a)")}</div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-primary">
          Responsável financeiro
        </legend>
        <GuardianPicker
          label="Buscar no Banco de Responsáveis"
          onPick={(g) =>
            setD({
              ...d,
              guardian_id: g.id,
              resp_nome: g.name,
              resp_email: g.email || d.resp_email,
              resp_celular: g.phone || d.resp_celular,
            })
          }
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {text("resp_nome", "Nome")}
          {text("resp_cpf", "CPF", { inputMode: "numeric" })}
          {text("resp_email", "E-mail (recebe o link)", { type: "email" })}
          {text("resp_celular", "Celular", { inputMode: "tel" })}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-primary">
          Negociação
        </legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {moneyField("valor_12x", "12x de (R$)")}
          {moneyField("valor_13x", "13x de (R$)")}
          {text("valor_outro", "Ou (outro plano)", {
            placeholder: "ex.: 4x de 2.639,00",
          })}
          {text("primeira_parcela", '1ª parcela (% de desconto ou "Isenta")')}
          <label className="text-sm">
            <span className="mb-1 block font-medium">
              Desconto na mensalidade (%)
            </span>
            <input
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              inputMode="decimal"
              className={input}
            />
          </label>
          {text("desconto_periodo", "Período do desconto", {
            placeholder: "vazio = o ano todo",
          })}
          <label className="text-sm">
            <span className="mb-1 block font-medium">Forma de pagamento</span>
            <select
              value={d.forma_pagamento}
              onChange={(e) => set("forma_pagamento", e.target.value)}
              className={input}
            >
              <option value="">Escolha</option>
              {PAGAMENTOS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          {moneyField("valor_pagamento", "Valor (R$)")}
          {text("vencimento", "Dia do vencimento", {
            inputMode: "numeric",
            placeholder: "ex.: 5",
          })}
          <label className="text-sm">
            <span className="mb-1 block font-medium">Número de filhos</span>
            <select
              value={d.filhos}
              onChange={(e) => set("filhos", e.target.value)}
              className={input}
            >
              {FILHOS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          {!Array.isArray(d.prime_dias) && !d.aluno_especial && (
            <label className="text-sm">
              <span className="mb-1 block font-medium">Prime</span>
              <select
                value={d.prime}
                onChange={(e) => set("prime", e.target.value)}
                className={input}
              >
                <option value="">Não</option>
                {PRIMES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          )}
          {(primeCount > 0 || (!Array.isArray(d.prime_dias) && d.prime)) &&
            moneyField("prime_valor", `Valor do ${primeCount ? `Prime ${primeCount}` : d.prime} (R$)`)}
        </div>
        {money.valor_12x.trim() && money.valor_13x.trim() && (
          <div className="text-sm" role="radiogroup" aria-label="Plano escolhido pela família">
            <span className="mb-1 block font-medium">
              Plano escolhido pela família
            </span>
            <div className="flex flex-wrap gap-3">
              {(["12x", "13x"] as const).map((o) => (
                <label key={o} className="inline-flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="opcao_parcelas"
                    checked={d.opcao_parcelas === o}
                    onChange={() => set("opcao_parcelas", o)}
                  />
                  {o === "12x" ? "12x (plano normal)" : "13x (com rematrícula antecipada)"}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1.5 text-sm">
          <span className="block font-medium">
            Dias de Prime{" "}
            <span className="font-normal text-secondary">
              (os da turma já vêm marcados; marque os extras)
            </span>
          </span>
          {Array.isArray(d.prime_dias) || d.aluno_especial ? (
            <div className="flex flex-wrap items-center gap-2">
              {PRIME_DAYS.map((day) => {
                const on = shownDays.includes(day);
                const stuck = d.aluno_especial || fixedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    disabled={stuck}
                    onClick={() =>
                      set(
                        "prime_dias",
                        on
                          ? shownDays.filter((x) => x !== day)
                          : [...shownDays, day],
                      )
                    }
                    className={
                      "min-h-9 rounded-lg border px-3 text-sm disabled:cursor-not-allowed " +
                      (on
                        ? "border-primary bg-primary text-white"
                        : "border-neutral-300 bg-white") +
                      (stuck && !on ? " opacity-40" : "")
                    }
                  >
                    {day}
                  </button>
                );
              })}
              <span className="font-medium">
                {d.aluno_especial ? "Sem Prime" : `Prime ${primeCount}`}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => set("prime_dias", primeFixedDays(d.turma))}
              className="min-h-9 rounded-lg border border-neutral-300 px-3 text-sm"
            >
              Marcar os dias de Prime (negociação antiga)
            </button>
          )}
          {allowsSpecial(d.turma) && (
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(d.aluno_especial)}
                onChange={(e) => set("aluno_especial", e.target.checked)}
              />
              Aluno especial (sem Prime), com autorização da direção
            </label>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <label key={i} className="text-sm">
              <span className="mb-1 block font-medium">Oficina {i + 1}</span>
              <input
                value={d.oficinas[i] ?? ""}
                onChange={(e) =>
                  set(
                    "oficinas",
                    [0, 1, 2].map((j) =>
                      j === i ? e.target.value : (d.oficinas[j] ?? ""),
                    ),
                  )
                }
                className={input}
              />
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("autorizado_por", "Autorizado por")}
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">Observações</span>
            <textarea
              value={d.observacoes}
              onChange={(e) => set("observacoes", e.target.value)}
              rows={3}
              className={input}
            />
          </label>
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Salvando…" : "Salvar negociação"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-10 rounded-lg border border-neutral-300 px-4 text-sm"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
