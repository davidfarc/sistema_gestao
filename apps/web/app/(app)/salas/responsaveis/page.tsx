"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Search, UserPlus, X } from "lucide-react";

import NewGuardianForm from "@/components/guardians/NewGuardianForm";
import {
  archiveGuardian,
  findStudents,
  listGuardians,
  setGuardianRoles,
  unlinkGuardian,
  updateGuardian,
  type GuardianRow,
} from "@/lib/guardians/actions";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/guardians/roles";

const SOURCE: Record<GuardianRow["source"], string> = {
  activesoft: "ActiveSoft",
  ficha: "Ficha 1",
  manual: "Cadastro manual",
};
const STATUS: Record<string, string> = {
  ativo: "aluno",
  matricula: "em matrícula",
  inativo: "inativo",
};
const input = "w-full rounded-lg border border-neutral-300 px-3 py-2";

export default function ResponsaveisPage() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [rows, setRows] = useState<GuardianRow[] | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    listGuardians(q, role)
      .then(setRows)
      .catch(() => setRows(null));
  }, [q, role]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  if (rows === null) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        O Banco de Responsáveis ainda não está ativo: falta aplicar a migration
        0077.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label
            htmlFor="busca-resp"
            className="mb-1 block text-sm font-medium"
          >
            Buscar
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
              aria-hidden="true"
            />
            <input
              id="busca-resp"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nome do responsável ou do aluno, celular, CPF"
              className="w-full rounded-lg border border-neutral-300 py-2 pl-9 pr-3"
            />
          </div>
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Papel</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2"
          >
            <option value="">Todos</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" /> Novo responsável
        </button>
      </div>

      {creating && (
        <section className="rounded-xl border border-black/5 bg-surface-lowest p-4">
          <h2 className="mb-3 font-semibold">Novo responsável</h2>
          <NewGuardianForm
            initialName={q}
            onCreated={(g) => {
              setCreating(false);
              setQ(g.name);
              setOpen(g.id);
            }}
            onUseExisting={(id) => {
              setCreating(false);
              setOpen(id);
              load();
            }}
            onCancel={() => setCreating(false)}
          />
        </section>
      )}

      {rows === undefined ? (
        <p className="text-sm text-secondary">Carregando…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-secondary">Nenhum responsável encontrado.</p>
      ) : (
        <>
          <p className="text-xs text-secondary">
            {rows.length >= 300
              ? "Mostrando os 300 primeiros. Refine a busca."
              : `${rows.length} responsáveis`}
          </p>
          <ul className="divide-y divide-black/5 rounded-xl border border-black/5 bg-surface-lowest">
            {rows.map((g) => (
              <li key={g.id} className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => setOpen(open === g.id ? null : g.id)}
                  aria-expanded={open === g.id}
                  className="w-full text-left"
                >
                  <span className="font-semibold">{g.name}</span>
                  {g.phone && (
                    <span className="text-sm text-secondary"> · {g.phone}</span>
                  )}
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    {g.students.length === 0 && (
                      <span className="text-xs text-secondary">
                        sem aluno ligado
                      </span>
                    )}
                    {g.students.map((s) => (
                      <span
                        key={s.id}
                        className="rounded-full bg-surface-low px-2 py-0.5 text-xs"
                      >
                        {s.name}
                        {s.room && ` (${s.room})`}:{" "}
                        {s.roles.length
                          ? s.roles.map((r) => ROLE_LABEL[r]).join(", ")
                          : s.relation || "sem papel"}
                      </span>
                    ))}
                  </span>
                </button>
                {open === g.id && <GuardianEditor g={g} onChanged={load} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function GuardianEditor({
  g,
  onChanged,
}: {
  g: GuardianRow;
  onChanged: () => void;
}) {
  const [f, setF] = useState({
    name: g.name,
    cpf: g.cpf,
    phone: g.phone,
    email: g.email,
    notes: g.notes,
  });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const [sq, setSq] = useState("");
  const [found, setFound] = useState<
    { id: string; name: string; room: string; status: string }[]
  >([]);

  useEffect(() => {
    if (sq.trim().length < 3) return setFound([]);
    const t = setTimeout(
      () =>
        findStudents(sq)
          .then(setFound)
          .catch(() => setFound([])),
      300,
    );
    return () => clearTimeout(t);
  }, [sq]);

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    ok = "Salvo.",
  ) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? ok : (r.error ?? "Erro."));
      if (r.ok) onChanged();
    });

  const toggle = (studentId: string, roles: Role[], r: Role) =>
    run(() =>
      setGuardianRoles(
        g.id,
        studentId,
        roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r],
      ),
    );

  return (
    <div className="mt-3 space-y-4 rounded-lg border border-neutral-200 p-3">
      <p className="text-xs text-secondary">Origem: {SOURCE[g.source]}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["name", "Nome completo"],
            ["phone", "Celular"],
            ["cpf", "CPF"],
            ["email", "E-mail"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="text-sm">
            <span className="mb-1 block font-medium">{label}</span>
            <input
              value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
              className={input}
            />
          </label>
        ))}
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Observações</span>
          <textarea
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            rows={2}
            className={input}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => updateGuardian(g.id, f))}
          className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Salvar dados
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (
              confirm(
                `Arquivar ${g.name}? Some das buscas, mas o histórico fica.`,
              )
            )
              run(() => archiveGuardian(g.id), "Arquivado.");
          }}
          className="min-h-10 rounded-lg border border-neutral-300 px-4 text-sm"
        >
          Arquivar
        </button>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold">Alunos e papéis</p>
        {g.students.length === 0 && (
          <p className="text-sm text-secondary">Nenhum aluno ligado.</p>
        )}
        <ul className="space-y-2">
          {g.students.map((s) => (
            <li
              key={s.id}
              className="rounded-lg bg-surface-low px-3 py-2 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <span>
                  <strong>{s.name}</strong>
                  {s.room && ` · ${s.room}`} · {STATUS[s.status] ?? s.status}
                  {s.relation && (
                    <span className="text-xs text-secondary">
                      {" "}
                      (origem: {s.relation})
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={`Desligar de ${s.name}`}
                  onClick={() =>
                    run(() => unlinkGuardian(g.id, s.id), "Desligado.")
                  }
                  className="text-secondary hover:text-red-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={s.roles.includes(r)}
                    disabled={pending}
                    onClick={() => toggle(s.id, s.roles, r)}
                    className={
                      s.roles.includes(r)
                        ? "rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-white"
                        : "rounded-full border border-neutral-300 px-2.5 py-1 text-xs"
                    }
                  >
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <label
            htmlFor={`ligar-${g.id}`}
            className="mb-1 block text-sm font-medium"
          >
            Ligar a um aluno
          </label>
          <input
            id={`ligar-${g.id}`}
            value={sq}
            onChange={(e) => setSq(e.target.value)}
            placeholder="Nome do aluno"
            className={input}
          />
          {found.length > 0 && (
            <ul className="mt-1 space-y-1">
              {found
                .filter((s) => !g.students.some((x) => x.id === s.id))
                .map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSq("");
                        run(
                          () => setGuardianRoles(g.id, s.id, []),
                          "Aluno ligado. Marque os papéis.",
                        );
                      }}
                      className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-left text-sm hover:border-primary"
                    >
                      {s.name}
                      {s.room && ` · ${s.room}`} ·{" "}
                      {STATUS[s.status] ?? s.status}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>
      {msg && (
        <p role="status" className="text-sm text-secondary">
          {msg}
        </p>
      )}
    </div>
  );
}
