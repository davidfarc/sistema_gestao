"use client";

import { useState } from "react";

import {
  importActivesoftPlans,
  listActivesoftYears,
  setFirstSchoolDay,
  type AnoActivesoft,
} from "@/lib/enrollment/planos-actions";

const input = "rounded-lg border border-neutral-300 px-3 py-2 text-sm";

/**
 * Planos de pagamento do ActiveSoft e 1º dia letivo, por ano (OpenSpec
 * `decisoes-no-inicio-matricula`). O sistema usa o catálogo para indicar o
 * plano exato de cada matrícula e a extensão preenche com ele.
 */
export function ActivesoftPanel({
  initial,
  initialError,
}: {
  initial: AnoActivesoft[];
  initialError: string;
}) {
  const [anos, setAnos] = useState(initial);
  const [error, setError] = useState(initialError);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [ano, setAno] = useState("");
  const [dias, setDias] = useState<Record<string, string>>(
    Object.fromEntries(initial.map((a) => [a.ano, a.primeiroDia])),
  );

  async function reload() {
    const r = await listActivesoftYears();
    if (r.ok) {
      setAnos(r.anos);
      setDias(Object.fromEntries(r.anos.map((a) => [a.ano, a.primeiroDia])));
    } else setError(r.error);
  }

  async function onFile(file: File) {
    setError("");
    setMsg("");
    setBusy(true);
    try {
      // Exportação do ActiveSoft: texto em ISO-8859-1.
      const texto = new TextDecoder("iso-8859-1").decode(await file.arrayBuffer());
      const r = await importActivesoftPlans(texto, ano);
      if (!r.ok) setError(r.error);
      else {
        const s = r.resumo;
        setMsg(
          `Planos de ${r.ano} importados: ${s.total} (${s.anual} anuais, ${s.rematricula} de rematrícula, ${s.oficina} oficinas, ${s.outro} outros).`,
        );
        await reload();
      }
    } catch {
      setError("Não foi possível importar agora. Confira a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDay(a: string) {
    setError("");
    setMsg("");
    const r = await setFirstSchoolDay(a, dias[a] ?? "").catch(() => ({
      ok: false as const,
      error: "Não foi possível salvar agora.",
    }));
    if (!r.ok) setError(r.error);
    else {
      setMsg(`1º dia letivo de ${a} salvo.`);
      await reload();
    }
  }

  return (
    <section aria-labelledby="activesoft-title" className="mt-8 space-y-4">
      <div>
        <h2 id="activesoft-title" className="text-lg font-semibold">
          ActiveSoft: planos de pagamento e 1º dia letivo
        </h2>
        <p className="text-sm text-secondary">
          Uma vez por ano: no ActiveSoft, em Financeiro → Configurações → Contas
          a receber → Planos de pagamento, exporte os planos do ano e envie o
          arquivo <code>.planopagamento</code> aqui. O card da matrícula usa a
          lista para indicar o plano exato (segmento, Prime e 12x/13x).
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Ano letivo (opcional)</span>
          <input
            value={ano}
            onChange={(e) => setAno(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="pelo arquivo"
            inputMode="numeric"
            className={`${input} w-32`}
          />
        </label>
        <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white">
          {busy ? "Importando…" : "Enviar arquivo de planos"}
          <input
            type="file"
            accept=".planopagamento,.txt,.ini"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void onFile(f);
            }}
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {msg && (
        <p role="status" className="text-sm text-emerald-800">
          {msg}
        </p>
      )}

      {anos.length > 0 && (
        <ul className="space-y-3">
          {anos.map((a) => (
            <li key={a.ano} className="rounded-lg border border-outline-variant p-3 text-sm">
              <p className="font-semibold">
                {a.ano}: {a.planos} planos
                {a.importadoEm && (
                  <span className="font-normal text-secondary">
                    {" "}
                    · importados em {new Date(a.importadoEm).toLocaleDateString("pt-BR")}
                    {a.importadoPor ? ` por ${a.importadoPor}` : ""}
                  </span>
                )}
              </p>
              {a.resumo && a.resumo.avisos.length > 0 && (
                <div className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                  <p className="font-medium">Para corrigir no ActiveSoft:</p>
                  <ul className="list-disc pl-5">
                    {a.resumo.avisos.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label>
                  <span className="mb-1 block font-medium">
                    1º dia letivo (data da primeira presença)
                  </span>
                  <input
                    type="date"
                    value={dias[a.ano] ?? ""}
                    onChange={(e) => setDias({ ...dias, [a.ano]: e.target.value })}
                    className={input}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void saveDay(a.ano)}
                  className="min-h-10 rounded-lg border border-neutral-300 px-3"
                >
                  Salvar data
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
