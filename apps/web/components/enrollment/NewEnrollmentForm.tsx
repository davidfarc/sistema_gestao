"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import GuardianPicker, {
  type PickedGuardian,
} from "@/components/guardians/GuardianPicker";
import { TURMAS } from "@/lib/enrollment/form1";
import { schoolYears } from "@/lib/enrollment/negotiation";
import {
  familiesForGuardian,
  startEnrollment,
  type FamilyOption,
} from "@/lib/enrollment/start";
import { searchAnamnese, type AnamneseHit } from "@/lib/enrollment/staff";

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Recife" });

/**
 * Nova matrícula: responsável (Banco de Responsáveis), aluno, turma e ano.
 * Um processo por aluno; irmão pode entrar no mesmo link da família. Quem já
 * marcou anamnese pelo /agendar pode ser puxado de lá (dados e ligação).
 */
export function NewEnrollmentForm({
  onCreated,
  onCancel,
}: {
  onCreated: (r: { cardId: string | null; familyId: string }) => void;
  onCancel?: () => void;
}) {
  const years = schoolYears();
  const [guardian, setGuardian] = useState<PickedGuardian | null>(null);
  const [families, setFamilies] = useState<FamilyOption[]>([]);
  const [familyId, setFamilyId] = useState("");
  const [student, setStudent] = useState("");
  const [turma, setTurma] = useState("");
  const [ano, setAno] = useState(years.preferred);
  const [showAnamnese, setShowAnamnese] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<AnamneseHit[]>([]);
  const [appt, setAppt] = useState<AnamneseHit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFamilies([]);
    setFamilyId("");
    if (guardian)
      familiesForGuardian(guardian.id)
        .then(setFamilies)
        .catch(() => setFamilies([]));
  }, [guardian]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim().length >= 3)
        searchAnamnese(q)
          .then(setHits)
          .catch(() => setHits([]));
      else setHits([]);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  async function submit() {
    setBusy(true);
    setError(null);
    const r = await startEnrollment({
      guardianId: guardian?.id,
      appointmentId: appt?.id,
      familyId: familyId || undefined,
      student,
      turma,
      ano,
    }).catch(() => ({
      ok: false as const,
      error: "Não foi possível criar. Tente de novo.",
    }));
    setBusy(false);
    if (r.ok) onCreated(r);
    else setError(r.error);
  }

  const field = "rounded-lg border border-neutral-300 px-3 py-2";
  return (
    <section className="grid gap-4 rounded-xl border border-neutral-200 bg-white p-5">
      <div>
        <h2 className="text-lg text-primary">Nova matrícula</h2>
        <p className="text-sm text-secondary">
          Um processo por aluno. Depois de criar, o card abre no pipeline
          Matrículas: preencha a negociação e envie o link à família.
        </p>
      </div>

      {appt ? (
        <p className="rounded-lg bg-surface-low p-3 text-sm">
          Ligada à anamnese de <strong>{appt.studentName}</strong> (
          {fmt(appt.startsAt)}), com o contato de {appt.guardianName}.{" "}
          <button
            type="button"
            onClick={() => setAppt(null)}
            className="text-primary underline"
          >
            desfazer
          </button>
        </p>
      ) : (
        <GuardianPicker label="Responsável" onPick={setGuardian} />
      )}

      {families.length > 0 && (
        <fieldset className="grid gap-1.5 text-sm">
          <legend className="mb-1 font-medium">
            Esse responsável já tem matrícula. É irmão(ã)?
          </legend>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="familia"
              checked={!familyId}
              onChange={() => setFamilyId("")}
            />{" "}
            Não, criar outro link
          </label>
          {families.map((f) => (
            <label key={f.id} className="flex items-center gap-2">
              <input
                type="radio"
                name="familia"
                checked={familyId === f.id}
                onChange={() => setFamilyId(f.id)}
              />
              Sim, no mesmo link de {f.label}
              {f.children.length > 0 && (
                <span className="text-secondary">
                  ({f.children.join(", ")})
                </span>
              )}
            </label>
          ))}
        </fieldset>
      )}

      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Nome do aluno</span>
          <input
            value={student}
            onChange={(e) => setStudent(e.target.value)}
            className={field}
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Turma</span>
          <select
            value={turma}
            onChange={(e) => setTurma(e.target.value)}
            className={field}
          >
            <option value="">Escolha…</option>
            {TURMAS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Ano letivo</span>
          <select
            value={ano}
            onChange={(e) => setAno(e.target.value)}
            className={field}
          >
            {years.options.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!appt && (
        <div className="text-sm">
          <button
            type="button"
            onClick={() => setShowAnamnese((v) => !v)}
            className="text-primary underline"
          >
            A família já marcou anamnese pelo link de agendamento?
          </button>
          {showAnamnese && (
            <div className="mt-2 grid gap-2">
              <span className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary"
                  aria-hidden="true"
                />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Nome do aluno ou do responsável"
                  aria-label="Buscar anamnese"
                  className="w-full rounded-lg border border-neutral-300 py-2 pl-9 pr-3"
                />
              </span>
              {hits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setAppt(h);
                    if (!student) setStudent(h.studentName);
                    setShowAnamnese(false);
                  }}
                  className="rounded-lg border border-neutral-200 px-3 py-2 text-left hover:border-primary"
                >
                  <span className="font-medium">{h.studentName}</span>{" "}
                  {h.studentClass && (
                    <span className="text-secondary">({h.studentClass})</span>
                  )}
                  <span className="block text-xs text-secondary">
                    Resp.: {h.guardianName} · anamnese em {fmt(h.startsAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={submit}
          className="min-h-10 rounded-lg bg-primary px-4 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Criando…" : "Criar matrícula"}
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
    </section>
  );
}
