"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { acceptNegotiation } from "@/lib/enrollment/negotiation-public";

export function AcceptForm({
  token,
  terms,
  respName,
}: {
  token: string;
  terms: { id: string; title: string; text: string }[];
  respName: string;
}) {
  const router = useRouter();
  const [checked, setChecked] = useState<string[]>([]);
  const [name, setName] = useState(respName);
  const [cpf, setCpf] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const all = terms.every((t) => checked.includes(t.id));

  return (
    <form
      className="space-y-4 rounded-2xl border border-black/5 bg-white p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const r = await acceptNegotiation(token, {
            checked,
            cpf,
            name,
          }).catch(() => ({
            ok: false as const,
            error: "Não foi possível registrar. Tente de novo.",
          }));
          if (r.ok) router.refresh();
          else setError(r.error);
        });
      }}
    >
      <h2 className="text-lg text-primary">Aceite da negociação</h2>
      <p className="text-sm text-neutral-700">
        Marque cada termo para confirmar que leu e concorda:
      </p>
      {terms.map((t, i) => (
        <label
          key={t.id}
          className="flex items-start gap-3 rounded-lg border border-neutral-200 p-3 text-sm"
        >
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={checked.includes(t.id)}
            onChange={(e) =>
              setChecked(
                e.target.checked
                  ? [...checked, t.id]
                  : checked.filter((x) => x !== t.id),
              )
            }
          />
          <span>
            Li e estou ciente do item {i + 1} (<strong>{t.title}</strong>).
          </span>
        </label>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Seu nome completo</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-neutral-300 px-3 py-2"
            autoComplete="name"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">
            Seu CPF (o do responsável financeiro)
          </span>
          <input
            value={cpf}
            onChange={(e) => setCpf(e.target.value)}
            inputMode="numeric"
            className="w-full rounded-lg border border-neutral-300 px-3 py-2"
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!all || pending}
        className="min-h-11 w-full rounded-lg bg-primary px-4 font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Registrando…" : "Li e aceito a negociação"}
      </button>
      <p className="text-xs text-neutral-500">
        Ao aceitar, registramos data, hora, CPF e o endereço de internet deste
        aparelho (assinatura eletrônica simples, Lei 14.063/2020). Você recebe
        uma cópia em PDF.
      </p>
    </form>
  );
}
