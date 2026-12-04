"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

export interface PickSlot {
  id: string;
  start: string;
  end: string;
  psychologist: string;
}

const monthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const addMonth = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return monthKey(new Date(y, m - 1 + n, 1));
};

/** Escolha de dia e horário livres da anamnese (usado no card e no link da família). */
export function AnamnesePicker({
  lang = "pt",
  loadDates,
  loadSlots,
  onBook,
}: {
  lang?: "pt" | "en";
  loadDates: (month: string) => Promise<string[]>;
  loadSlots: (date: string) => Promise<PickSlot[]>;
  onBook: (slotId: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const t =
    lang === "en"
      ? {
          none: "No times available this month.",
          pick: "Choose a day",
          times: "Choose a time",
          book: "Confirm",
          wait: "Booking…",
          with: "with",
        }
      : {
          none: "Sem horários livres neste mês.",
          pick: "Escolha o dia",
          times: "Escolha o horário",
          book: "Confirmar",
          wait: "Agendando…",
          with: "com",
        };
  const locale = lang === "en" ? "en-US" : "pt-BR";
  const first = monthKey(new Date());
  const [month, setMonth] = useState(first);
  const [dates, setDates] = useState<string[] | null>(null);
  const [day, setDay] = useState("");
  const [slots, setSlots] = useState<PickSlot[] | null>(null);
  const [slot, setSlot] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setDates(null);
    setDay("");
    loadDates(month)
      .then(setDates)
      .catch(() => setDates([]));
  }, [month, loadDates]);

  useEffect(() => {
    setSlots(null);
    setSlot("");
    if (day)
      loadSlots(day)
        .then(setSlots)
        .catch(() => setSlots([]));
  }, [day, loadSlots]);

  const label = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(locale, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
    });
  const monthLabel = new Date(`${month}-15T12:00:00`).toLocaleDateString(
    locale,
    { month: "long", year: "numeric" },
  );

  return (
    <div className="grid gap-3 text-sm">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Mês anterior"
          disabled={month <= first}
          onClick={() => setMonth(addMonth(month, -1))}
          className="rounded-lg border border-neutral-300 p-1.5 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="min-w-36 text-center font-medium capitalize">
          {monthLabel}
        </span>
        <button
          type="button"
          aria-label="Próximo mês"
          disabled={month >= addMonth(first, 3)}
          onClick={() => setMonth(addMonth(month, 1))}
          className="rounded-lg border border-neutral-300 p-1.5 disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {dates === null ? (
        <Loader2
          className="h-4 w-4 animate-spin text-secondary"
          aria-hidden="true"
        />
      ) : dates.length === 0 ? (
        <p className="text-secondary">{t.none}</p>
      ) : (
        <div
          role="group"
          aria-label={t.pick}
          className="flex flex-wrap gap-1.5"
        >
          {dates.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={day === d}
              onClick={() => setDay(d)}
              className={
                "min-h-10 rounded-lg border px-3 " +
                (day === d
                  ? "border-primary bg-primary text-white"
                  : "border-neutral-300")
              }
            >
              {label(d)}
            </button>
          ))}
        </div>
      )}
      {day &&
        (slots === null ? (
          <Loader2
            className="h-4 w-4 animate-spin text-secondary"
            aria-hidden="true"
          />
        ) : (
          <div
            role="group"
            aria-label={t.times}
            className="flex flex-wrap gap-1.5"
          >
            {slots.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={slot === s.id}
                onClick={() => setSlot(s.id)}
                title={`${t.with} ${s.psychologist}`}
                className={
                  "min-h-10 rounded-lg border px-3 " +
                  (slot === s.id
                    ? "border-primary bg-primary text-white"
                    : "border-neutral-300")
                }
              >
                {s.start}
              </button>
            ))}
          </div>
        ))}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {slot && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            const r = await onBook(slot).catch(() => ({
              ok: false,
              error: "Erro.",
            }));
            setBusy(false);
            if (!r.ok) {
              setError(r.error ?? "Erro.");
              setDay("");
              loadDates(month)
                .then(setDates)
                .catch(() => setDates([]));
            }
          }}
          className="min-h-10 w-fit rounded-lg bg-primary px-4 font-medium text-white disabled:opacity-50"
        >
          {busy ? t.wait : t.book}
        </button>
      )}
    </div>
  );
}
