"use client";

import { useEffect, useState } from "react";
import { Search, UserPlus } from "lucide-react";

import {
  findGuardians,
  guardianContact,
  type GuardianHit,
} from "@/lib/guardians/actions";

import NewGuardianForm from "./NewGuardianForm";

export interface PickedGuardian {
  id: string;
  name: string;
  phone: string;
  email: string;
}

/**
 * Escolher um responsável do Banco de Responsáveis em qualquer cadastro.
 * Quem não tem Gestão de Vila vê só nome, celular mascarado e alunos; ao
 * escolher, o contato completo vem do servidor para preencher o formulário.
 * Não achou? "Cadastrar novo", com a trava de duplicidade.
 */
export default function GuardianPicker({
  onPick,
  label = "Responsável",
}: {
  onPick: (g: PickedGuardian) => void;
  label?: string;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<GuardianHit[]>([]);
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<PickedGuardian | null>(null);

  useEffect(() => {
    if (picked || creating) return;
    const t = setTimeout(() => {
      findGuardians(q)
        .then(setHits)
        .catch(() => setHits([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q, picked, creating]);

  async function choose(id: string) {
    const c = await guardianContact(id).catch(() => null);
    if (!c) return;
    const g = { id, ...c };
    setPicked(g);
    setCreating(false);
    onPick(g);
  }

  if (picked) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-surface-low px-3 py-2 text-sm">
        <span>
          {label}: <strong>{picked.name}</strong>
        </span>
        <button
          type="button"
          onClick={() => {
            setPicked(null);
            setQ("");
          }}
          className="text-primary underline"
        >
          trocar
        </button>
      </div>
    );
  }

  if (creating) {
    return (
      <div className="rounded-lg border border-neutral-200 p-3">
        <p className="mb-2 text-sm font-semibold">Novo responsável</p>
        <NewGuardianForm
          initialName={q}
          onCreated={(g) => {
            setPicked(g);
            setCreating(false);
            onPick(g);
          }}
          onUseExisting={choose}
          onCancel={() => setCreating(false)}
        />
      </div>
    );
  }

  return (
    <div>
      <label
        htmlFor="guardian-picker"
        className="mb-1 block text-sm font-medium"
      >
        {label} (busque no Banco de Responsáveis)
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
          aria-hidden="true"
        />
        <input
          id="guardian-picker"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nome, celular, CPF ou nome do aluno"
          autoComplete="off"
          className="w-full rounded-lg border border-neutral-300 py-2 pl-9 pr-3"
        />
      </div>
      {hits.length > 0 && (
        <ul className="mt-2 space-y-1">
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => choose(h.id)}
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-left text-sm hover:border-primary"
              >
                <strong>{h.name}</strong>
                {h.phone && (
                  <span className="text-secondary"> · {h.phone}</span>
                )}
                {h.students.length > 0 && (
                  <span className="block text-xs text-secondary">
                    Alunos: {h.students.join(", ")}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 3 && (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" /> Não encontrei:
          cadastrar novo
        </button>
      )}
    </div>
  );
}
