"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Ban } from "lucide-react";

import { createGuardian, type GuardianHit } from "@/lib/guardians/actions";

const input = "w-full rounded-lg border border-neutral-300 px-3 py-2";

/**
 * Cadastro de responsável com a trava de duplicidade: CPF ou celular repetido
 * bloqueia; nome parecido mostra quem já existe e exige confirmar, por escrito,
 * que é outra pessoa.
 */
export default function NewGuardianForm({
  initialName = "",
  onCreated,
  onUseExisting,
  onCancel,
}: {
  initialName?: string;
  onCreated: (g: {
    id: string;
    name: string;
    phone: string;
    email: string;
  }) => void;
  onUseExisting?: (id: string) => void;
  onCancel?: () => void;
}) {
  const [f, setF] = useState({
    name: initialName,
    cpf: "",
    phone: "",
    email: "",
  });
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [similar, setSimilar] = useState<GuardianHit[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, start] = useTransition();
  const set =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
      setF({ ...f, [k]: e.target.value });
      setBlocked(null);
      if (k !== "email") {
        setSimilar([]);
        setConfirmed(false);
      }
    };

  function save() {
    setError("");
    start(async () => {
      const r = await createGuardian({ ...f, confirmNew: confirmed });
      if (r.ok) {
        onCreated({
          id: r.id,
          name: f.name.trim(),
          phone: f.phone,
          email: f.email,
        });
        return;
      }
      setError(r.error);
      if ("blocked" in r) {
        setBlocked(r.blocked);
        setSimilar(r.similar);
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Nome completo</span>
          <input
            value={f.name}
            onChange={set("name")}
            className={input}
            autoComplete="off"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Celular (com DDD)</span>
          <input
            value={f.phone}
            onChange={set("phone")}
            inputMode="tel"
            placeholder="(81) 90000-0000"
            className={input}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">CPF</span>
          <input
            value={f.cpf}
            onChange={set("cpf")}
            inputMode="numeric"
            className={input}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">E-mail</span>
          <input
            value={f.email}
            onChange={set("email")}
            type="email"
            className={input}
          />
        </label>
      </div>

      {blocked && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          <Ban className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            {error} <strong>{blocked.name}</strong>.
            {onUseExisting && (
              <button
                type="button"
                onClick={() => onUseExisting(blocked.id)}
                className="ml-2 font-semibold underline"
              >
                Usar este cadastro
              </button>
            )}
          </div>
        </div>
      )}

      {!blocked && similar.length > 0 && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Já existe
            responsável com nome parecido:
          </p>
          <ul className="space-y-1">
            {similar.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2">
                <span>
                  <strong>{g.name}</strong>
                  {g.phone && ` · ${g.phone}`}
                  {g.students.length > 0 && ` · ${g.students.join(", ")}`}
                </span>
                {onUseExisting && (
                  <button
                    type="button"
                    onClick={() => onUseExisting(g.id)}
                    className="font-semibold underline"
                  >
                    É esta pessoa
                  </button>
                )}
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1"
            />
            <span>
              Conferi a lista: é outra pessoa e ainda não tem cadastro.
            </span>
          </label>
        </div>
      )}

      {error && !blocked && similar.length === 0 && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={save}
          disabled={pending || (similar.length > 0 && !confirmed)}
          className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Salvando…" : "Cadastrar responsável"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-10 rounded-lg border border-neutral-300 px-4 text-sm"
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}
