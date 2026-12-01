"use client";

import { useState, type FormEvent } from "react";

import { answerSurvey } from "./actions";

const RESOLVIDO = ["Sim", "Em parte", "Não"];
const SCALE = Array.from({ length: 11 }, (_, i) => i);

/** Escala de 0 a 10 em botões, com as pontas explicadas. */
function Scale({
  id,
  value,
  onChange,
  low,
  high,
}: {
  id: string;
  value: number | null;
  onChange: (n: number) => void;
  low: string;
  high: string;
}) {
  return (
    <div className="grid gap-1.5">
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-11 gap-1">
        {SCALE.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={
              "min-h-11 rounded-lg border text-sm font-semibold tabular-nums transition-colors " +
              (value === n ? "border-primary bg-primary text-white" : "border-neutral-300 bg-white text-neutral-800 hover:border-primary")
            }
          >
            {n}
          </button>
        ))}
      </div>
      <p className="flex justify-between text-xs text-neutral-500">
        <span>{low}</span>
        <span>{high}</span>
      </p>
    </div>
  );
}

export function SurveyForm({ token }: { token: string }) {
  const [resolvido, setResolvido] = useState<string | null>(null);
  const [justificativa, setJustificativa] = useState("");
  const [encaminhamento, setEncaminhamento] = useState<number | null>(null);
  const [atendimento, setAtendimento] = useState<number | null>(null);
  const [recomendacao, setRecomendacao] = useState<number | null>(null);
  const [porque, setPorque] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (resolvido === null) return setError("Diga se a sua demanda foi resolvida.");
    if (encaminhamento === null || atendimento === null || recomendacao === null) {
      return setError("Responda as três notas, de 0 a 10.");
    }
    setSending(true);
    setError(null);
    const res = await answerSurvey(token, {
      resolvido,
      justificativa,
      notaEncaminhamento: encaminhamento,
      notaAtendimento: atendimento,
      recomendacao,
      porque,
    }).catch(() => ({ ok: false as const, error: "Não foi possível registrar agora. Tente de novo em instantes." }));
    setSending(false);
    if (res.ok) setDone(true);
    else setError(res.error);
  }

  if (done) {
    return (
      <p role="status" className="rounded-xl border border-neutral-200 bg-white p-6 text-center text-lg text-neutral-800">
        Resposta registrada. Obrigado pela sua opinião!
      </p>
    );
  }

  const chip = (on: boolean) =>
    "min-h-12 rounded-xl border px-4 text-base font-medium transition-colors " +
    (on ? "border-primary bg-primary text-white" : "border-neutral-300 bg-white text-neutral-800 hover:border-primary");
  const legend = "mb-2 font-semibold text-neutral-900";
  const area = "rounded-xl border border-neutral-300 p-3 text-base outline-none focus:border-primary";

  return (
    <form onSubmit={submit} className="grid gap-7 rounded-2xl border border-neutral-200 bg-white p-5">
      <fieldset className="grid gap-3">
        <legend className={legend}>1. Sua demanda foi resolvida?</legend>
        <div className="grid grid-cols-3 gap-2">
          {RESOLVIDO.map((r) => (
            <button key={r} type="button" aria-pressed={resolvido === r} onClick={() => setResolvido(r)} className={chip(resolvido === r)}>
              {r}
            </button>
          ))}
        </div>
        <label className="grid gap-1.5 text-sm text-neutral-700">
          Quer explicar? (opcional)
          <textarea id="justificativa" value={justificativa} onChange={(e) => setJustificativa(e.target.value)} maxLength={2000} rows={3} className={area} />
        </label>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend id="q-encaminhamento" className={legend}>
          2. Qual o seu grau de satisfação com o encaminhamento dado à sua demanda?
        </legend>
        <Scale id="q-encaminhamento" value={encaminhamento} onChange={setEncaminhamento} low="0 = nada satisfeito" high="10 = muito satisfeito" />
      </fieldset>

      <fieldset className="grid gap-2">
        <legend id="q-atendimento" className={legend}>
          3. Qual o seu grau de satisfação com o atendimento que você recebeu da equipe Eccoprime?
        </legend>
        <Scale id="q-atendimento" value={atendimento} onChange={setAtendimento} low="0 = nada satisfeito" high="10 = muito satisfeito" />
      </fieldset>

      <fieldset className="grid gap-2">
        <legend id="q-recomendacao" className={legend}>
          4. Com base neste atendimento, qual a probabilidade de você recomendar a Eccoprime a amigos ou familiares?
        </legend>
        <Scale id="q-recomendacao" value={recomendacao} onChange={setRecomendacao} low="0 = nada provável" high="10 = com certeza" />
      </fieldset>

      <label className="grid gap-2">
        <span className="font-semibold text-neutral-900">5. Por que você deu essa nota? (opcional)</span>
        <textarea id="porque" value={porque} onChange={(e) => setPorque(e.target.value)} maxLength={2000} rows={3} className={area} />
      </label>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={sending}
        className="min-h-12 rounded-xl bg-primary px-4 text-base font-semibold text-white hover:bg-primary-high disabled:opacity-60"
      >
        {sending ? "Enviando…" : "Enviar resposta"}
      </button>
    </form>
  );
}
