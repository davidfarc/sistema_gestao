"use client";

import { useCallback, useState } from "react";
import { Check, Loader2, Lock, Upload } from "lucide-react";

import type { Journey } from "@/lib/enrollment/journey";
import { AnamnesePicker } from "@/components/enrollment/AnamnesePicker";
import {
  childJourney,
  familyAnamneseDates,
  familyAnamneseSlots,
  familyBookAnamnese,
  setFamilyDocNA,
} from "@/lib/enrollment/public";
import type { Lang } from "@/lib/enrollment/schema";

const T = {
  pt: {
    title: "Etapas da matrícula",
    s1: "1. Negociação",
    s2: "2. Documentos",
    s3: "3. Fichas",
    negOk: "Negociação aceita.",
    negOpen: "Abrir e aceitar a negociação",
    negWait:
      "A escola está preparando a sua ficha de negociação. Você recebe o link por e-mail.",
    negFirst: "Os documentos ficam disponíveis depois do aceite da negociação.",
    docsIntro:
      "Envie cada documento (PDF ou foto do celular, até 15 MB). Eles vão direto para a pasta do aluno na escola.",
    send: "Enviar",
    sendMore: "Enviar outro arquivo",
    sending: "Enviando…",
    na: "Não se aplica",
    undoNa: "Desfazer",
    naDone: 'Marcado como "não se aplica".',
    received: "Recebido",
    released: "Fichas liberadas: preencha abaixo.",
    locked:
      'As fichas abrem depois do aceite da negociação e quando todos os documentos forem enviados (ou marcados como "não se aplica"). Se precisar de ajuda, fale com a secretaria.',
    progress: (a: number, b: number) => `${a} de ${b} documentos resolvidos`,
    s4: "4. Anamnese",
    anLocked:
      "O agendamento da anamnese abre quando a escola enviar o contrato para o seu e-mail.",
    anOpen:
      "Escolha o dia e o horário da anamnese (conversa com a psicóloga da escola). Os dados do aluno já vão preenchidos.",
    anBooked: (w: string, p: string) =>
      `Anamnese marcada para ${w}, com ${p}. Para remarcar, fale com a secretaria.`,
    anDone: "Anamnese realizada.",
    anBookedPlain:
      "Anamnese já combinada com a escola. Para remarcar, fale com a secretaria.",
    showSteps: "Ver etapas",
    hideSteps: "Recolher etapas",
    cNeg: "Negociação",
    cDocs: (a: number, b: number) => `Documentos ${a} de ${b}`,
    cForms: "Fichas: preencha abaixo",
    cAnOpen: "Anamnese: escolha o horário",
    cAnBooked: "Anamnese marcada",
    cAnDone: "Anamnese realizada",
  },
  en: {
    title: "Enrollment steps",
    s1: "1. Negotiation",
    s2: "2. Documents",
    s3: "3. Forms",
    negOk: "Negotiation accepted.",
    negOpen: "Open and accept the negotiation",
    negWait:
      "The school is preparing your negotiation form. You will receive the link by e-mail.",
    negFirst: "Documents become available after the negotiation is accepted.",
    docsIntro:
      "Upload each document (PDF or a phone photo, up to 15 MB). They go straight to the student's folder at school.",
    send: "Upload",
    sendMore: "Upload another file",
    sending: "Uploading…",
    na: "Not applicable",
    undoNa: "Undo",
    naDone: 'Marked as "not applicable".',
    received: "Received",
    released: "Forms unlocked: fill them in below.",
    locked:
      'The forms open after the negotiation is accepted and once every document is uploaded (or marked as "not applicable"). If you need help, contact the school office.',
    progress: (a: number, b: number) => `${a} of ${b} documents done`,
    s4: "4. Intake interview",
    anLocked:
      "Booking the intake interview opens once the school e-mails you the contract.",
    anOpen:
      "Choose the day and time of the intake interview (a talk with the school psychologist). The student's details are already filled in.",
    anBooked: (w: string, p: string) =>
      `Intake interview booked for ${w}, with ${p}. To reschedule, contact the school office.`,
    anDone: "Intake interview done.",
    anBookedPlain:
      "Intake interview already arranged with the school. To reschedule, contact the school office.",
    showSteps: "Show steps",
    hideSteps: "Collapse steps",
    cNeg: "Negotiation",
    cDocs: (a: number, b: number) => `Documents ${a} of ${b}`,
    cForms: "Forms: fill them in below",
    cAnOpen: "Intake interview: pick a time",
    cAnBooked: "Intake interview booked",
    cAnDone: "Intake interview done",
  },
};

/** Caminho da família no link: negociação → documentos → fichas. */
export function FamilyJourney({
  token,
  childId,
  journey,
  lang,
  onChange,
}: {
  token: string;
  childId: string;
  journey: Journey;
  lang: Lang;
  onChange: (j: Journey) => void;
}) {
  const t = T[lang];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const neg = journey.negotiation;
  const negPending = Boolean(neg && neg.status !== "aceita");
  const done = journey.docs.filter((d) => d.state !== "pendente").length;
  const [open, setOpen] = useState(!journey.released || negPending);
  const an = journey.anamnese;
  const loadDates = useCallback(
    (m: string) => familyAnamneseDates(token, childId, m),
    [token, childId],
  );
  const loadSlots = useCallback(
    (d: string) => familyAnamneseSlots(token, childId, d),
    [token, childId],
  );

  async function upload(key: string, file: File) {
    setBusy(key);
    setError(null);
    const fd = new FormData();
    fd.set("token", token);
    fd.set("child", childId);
    fd.set("task", key);
    fd.set("file", file);
    const r: { ok?: boolean; error?: string } = await fetch(
      "/api/matricula/familia-documento",
      { method: "POST", body: fd },
    )
      .then((x) => x.json())
      .catch(() => ({
        ok: false,
        error:
          lang === "pt"
            ? "Não foi possível enviar. Tente de novo."
            : "Upload failed. Please try again.",
      }));
    if (!r.ok) setError(r.error ?? "Erro.");
    const j = await childJourney(token, childId).catch(() => null);
    if (j) onChange(j);
    setBusy(null);
  }

  async function na(key: string, value: boolean) {
    setBusy(key);
    setError(null);
    const r = await setFamilyDocNA(token, childId, key, value).catch(
      () => null,
    );
    if (!r?.ok) setError(r?.error ?? "Erro.");
    else if (r.journey) onChange(r.journey);
    setBusy(null);
  }

  const step = (label: string, state: "ok" | "now" | "locked") => (
    <span className="flex items-center gap-2 font-semibold">
      {state === "ok" ? (
        <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
      ) : state === "locked" ? (
        <Lock className="h-4 w-4 text-neutral-400" aria-hidden="true" />
      ) : (
        <span
          className="h-2.5 w-2.5 rounded-full bg-primary"
          aria-hidden="true"
        />
      )}
      {label}
    </span>
  );

  // Fichas liberadas: as etapas viram uma linha só, para não empurrar a ficha para baixo.
  const compact = journey.released && !negPending;
  if (compact && !open) {
    const ok = (txt: string) => (
      <span className="inline-flex items-center gap-1">
        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
        {txt}
      </span>
    );
    return (
      <section
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-700"
        aria-label={t.title}
      >
        {neg && ok(t.cNeg)}
        {done === journey.docs.length ? (
          ok(t.cDocs(done, journey.docs.length))
        ) : (
          <span>{t.cDocs(done, journey.docs.length)}</span>
        )}
        <span className="font-semibold text-primary">{t.cForms}</span>
        {an?.state === "open" && (
          <span className="font-semibold text-primary">{t.cAnOpen}</span>
        )}
        {an?.state === "booked" && ok(t.cAnBooked)}
        {an?.state === "done" && ok(t.cAnDone)}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="ml-auto font-semibold text-primary underline"
        >
          {t.showSteps}
        </button>
      </section>
    );
  }

  return (
    <section
      className="grid gap-4 rounded-2xl border border-neutral-200 bg-white p-5"
      aria-label={t.title}
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex items-center justify-between text-left"
      >
        <h2 className="text-lg text-primary">{t.title}</h2>
        <span className="text-sm text-neutral-600">
          {compact ? t.hideSteps : t.progress(done, journey.docs.length)}
        </span>
      </button>
      {open && (
        <>
          <div className="grid gap-2">
            {step(t.s1, !neg || neg.status === "aceita" ? "ok" : "now")}
            <p className="pl-6 text-sm text-neutral-700">
              {!neg || neg.status === "aceita" ? (
                neg ? (
                  t.negOk
                ) : (
                  "—"
                )
              ) : neg.token ? (
                <a
                  href={`/negociacao/${neg.token}`}
                  className="font-semibold text-primary underline"
                >
                  {t.negOpen}
                </a>
              ) : (
                t.negWait
              )}
            </p>
          </div>

          <div className="grid gap-2">
            {step(
              t.s2,
              negPending
                ? "locked"
                : done === journey.docs.length
                  ? "ok"
                  : "now",
            )}
            {negPending ? (
              <p className="pl-6 text-sm text-neutral-600">{t.negFirst}</p>
            ) : (
              <div className="grid gap-2 pl-6">
                <p className="text-sm text-neutral-600">{t.docsIntro}</p>
                <ul className="grid gap-2">
                  {journey.docs.map((d) => (
                    <li
                      key={d.key}
                      className="grid gap-1.5 rounded-xl border border-neutral-200 p-3 text-sm"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span>
                          <span
                            className={
                              d.state === "na"
                                ? "text-neutral-500 line-through"
                                : "font-medium text-neutral-900"
                            }
                          >
                            {d.label}
                          </span>
                          {d.hint && (
                            <span className="block text-xs text-neutral-600">
                              {d.hint}
                            </span>
                          )}
                        </span>
                        {d.state === "feito" && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                            <Check className="h-3 w-3" aria-hidden="true" />{" "}
                            {t.received}
                          </span>
                        )}
                      </span>
                      {d.files.length > 0 && (
                        <span className="text-xs text-neutral-600">
                          {d.files.join(" · ")}
                        </span>
                      )}
                      {d.state === "na" ? (
                        <span className="text-xs text-neutral-600">
                          {t.naDone}{" "}
                          {d.byFamily && (
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => na(d.key, false)}
                              className="font-semibold text-primary underline"
                            >
                              {t.undoNa}
                            </button>
                          )}
                        </span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-2">
                          <label
                            className={
                              "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium " +
                              (d.state === "feito"
                                ? "border-neutral-300 text-neutral-700"
                                : "border-primary bg-primary text-white")
                            }
                          >
                            {busy === d.key ? (
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Upload className="h-4 w-4" aria-hidden="true" />
                            )}
                            {busy === d.key
                              ? t.sending
                              : d.state === "feito"
                                ? t.sendMore
                                : t.send}
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              className="sr-only"
                              disabled={busy !== null}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (f) void upload(d.key, f);
                              }}
                            />
                          </label>
                          {d.familyNA && d.state === "pendente" && (
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => na(d.key, true)}
                              className="min-h-10 rounded-lg border border-neutral-300 px-3 text-sm text-neutral-700"
                            >
                              {t.na}
                            </button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </>
      )}
      <div className="grid gap-1">
        {step(t.s3, journey.released && !negPending ? "now" : "locked")}
        <p className="pl-6 text-sm text-neutral-700">
          {journey.released && !negPending ? t.released : t.locked}
        </p>
      </div>
      {an && (
        <div className="grid gap-1">
          {step(
            t.s4,
            an.state === "done" || an.state === "booked"
              ? "ok"
              : an.state === "open"
                ? "now"
                : "locked",
          )}
          <div className="pl-6 text-sm text-neutral-700">
            {an.state === "done" ? (
              t.anDone
            ) : an.state === "booked" && an.startsAt ? (
              t.anBooked(
                new Date(an.startsAt).toLocaleString(
                  lang === "en" ? "en-US" : "pt-BR",
                  {
                    timeZone: "America/Recife",
                    weekday: "long",
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                ),
                an.psychologist ?? "",
              )
            ) : an.state === "booked" ? (
              t.anBookedPlain
            ) : an.state === "open" ? (
              <div className="grid gap-2">
                <p>{t.anOpen}</p>
                <AnamnesePicker
                  lang={lang}
                  loadDates={loadDates}
                  loadSlots={loadSlots}
                  onBook={async (slotId) => {
                    const r = await familyBookAnamnese(token, childId, slotId);
                    if (r.ok && r.journey) onChange(r.journey);
                    return r;
                  }}
                />
              </div>
            ) : (
              t.anLocked
            )}
          </div>
        </div>
      )}
    </section>
  );
}
