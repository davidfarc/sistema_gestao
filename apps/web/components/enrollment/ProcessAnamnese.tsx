"use client";

import { CalendarCheck, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  anamneseDates,
  anamneseSlots,
  linkExistingAnamnese,
  processAnamnese,
  setAnamneseReleased,
  staffBookAnamnese,
  unlinkAnamnese,
  type ProcessAnamnese as Info,
} from "@/lib/enrollment/anamnese-actions";
import { searchAnamnese, type AnamneseHit } from "@/lib/enrollment/staff";

import { AnamnesePicker } from "./AnamnesePicker";

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Recife",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const STATUS: Record<string, string> = {
  CONFIRMED: "confirmada",
  COMPLETED: "realizada",
  NO_SHOW: "família não compareceu",
};

/** Anamnese dentro do card da matrícula: marcar, ligar uma já marcada, liberar para a família. */
export function ProcessAnamnese({
  processId,
  onChanged,
}: {
  processId: string;
  onChanged: () => void;
}) {
  const [info, setInfo] = useState<Info | null>(null);
  const [mode, setMode] = useState<"" | "book" | "link">("");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<AnamneseHit[]>([]);
  const [msg, setMsg] = useState("");

  const reload = useCallback(() => {
    processAnamnese(processId)
      .then(setInfo)
      .catch(() => setInfo(null));
  }, [processId]);
  useEffect(reload, [reload]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (mode === "link" && q.trim().length >= 3)
        searchAnamnese(q)
          .then(setHits)
          .catch(() => setHits([]));
      else setHits([]);
    }, 300);
    return () => clearTimeout(t);
  }, [q, mode]);

  const loadDates = useCallback(
    (m: string) => anamneseDates(processId, m),
    [processId],
  );
  const loadSlots = useCallback(
    (d: string) => anamneseSlots(processId, d),
    [processId],
  );

  const done = (r: { ok: boolean; error?: string }, ok: string) => {
    setMsg(r.ok ? ok : (r.error ?? "Erro."));
    if (r.ok) {
      setMode("");
      reload();
      onChanged();
    }
    return r;
  };

  if (!info) return null;
  const a = info.appointment;
  return (
    <div className="mb-2 grid gap-2 rounded-lg border border-outline-variant px-3 py-2 text-sm">
      {a ? (
        <p className="flex flex-wrap items-center gap-x-2">
          <CalendarCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>
            <strong>{when(a.startsAt)}</strong> com {a.psychologist} (
            {a.segment}) · {STATUS[a.status] ?? a.status} · {a.code}
          </span>
          <button
            type="button"
            className="text-xs text-secondary underline"
            onClick={async () => {
              if (
                confirm(
                  "Desligar esta anamnese da matrícula? O agendamento continua na Central de Anamneses.",
                )
              )
                done(await unlinkAnamnese(processId), "Anamnese desligada.");
            }}
          >
            desligar
          </button>
          <span className="block w-full text-xs text-secondary">
            Para remarcar ou cancelar: Novos alunos → Agendamentos.
          </span>
        </p>
      ) : (
        <>
          <p className="text-secondary">
            Sem anamnese marcada
            {info.segment
              ? ` (segmento: ${info.segment.name})`
              : " — defina a turma do aluno para agendar"}
            .
          </p>
          <div className="flex flex-wrap gap-2">
            {info.segment && (
              <button
                type="button"
                onClick={() => setMode(mode === "book" ? "" : "book")}
                className="rounded-lg border border-primary px-2.5 py-1 font-semibold text-primary"
              >
                Agendar anamnese
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode(mode === "link" ? "" : "link")}
              className="rounded-lg border border-neutral-300 px-2.5 py-1"
            >
              Ligar a uma anamnese já marcada
            </button>
          </div>
          {mode === "book" && (
            <AnamnesePicker
              loadDates={loadDates}
              loadSlots={loadSlots}
              onBook={async (slotId) =>
                done(
                  await staffBookAnamnese(processId, slotId),
                  "Anamnese marcada. A família recebe a confirmação por e-mail.",
                )
              }
            />
          )}
          {mode === "link" && (
            <div className="grid gap-1.5">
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
                  onClick={async () =>
                    done(
                      await linkExistingAnamnese(processId, h.id),
                      "Anamnese ligada à matrícula.",
                    )
                  }
                  className="rounded-lg border border-neutral-200 px-3 py-2 text-left hover:border-primary"
                >
                  <span className="font-medium">{h.studentName}</span> · resp.{" "}
                  {h.guardianName} · {when(h.startsAt)}
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-secondary">
            {info.familyMayBook && !info.released
              ? "A família já pode agendar pelo link (1ª mensalidade paga)."
              : info.released
                ? "Agendamento pela família liberado antes do pagamento. "
                : "A família poderá agendar pelo link depois da 1ª mensalidade paga. "}
            {!(info.familyMayBook && !info.released) && (
              <button
                type="button"
                className="font-semibold text-primary underline"
                onClick={async () =>
                  done(
                    await setAnamneseReleased(processId, !info.released),
                    info.released
                      ? "Liberação desfeita."
                      : "A família já pode agendar pelo link.",
                  )
                }
              >
                {info.released ? "Desfazer" : "Liberar agora"}
              </button>
            )}
          </p>
        </>
      )}
      {msg && (
        <p role="status" className="text-xs">
          {msg}
        </p>
      )}
    </div>
  );
}
