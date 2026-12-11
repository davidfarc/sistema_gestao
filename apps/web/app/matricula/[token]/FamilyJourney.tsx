"use client";

import { useCallback, useState } from "react";
import { ArrowRight, Check, Info, Loader2, Upload } from "lucide-react";

import type { Journey } from "@/lib/enrollment/journey";
import { AnamnesePicker } from "@/components/enrollment/AnamnesePicker";
import {
  childJourney,
  familyAnamneseDates,
  familyAnamneseSlots,
  familyBookAnamnese,
  familyBookDevolutiva,
  familyDevolutivaDates,
  familyDevolutivaSlots,
  deferTransfer,
  setFamilyDocNA,
} from "@/lib/enrollment/public";
import { FORM_PATH } from "@/lib/enrollment/forms";
import type { Lang } from "@/lib/enrollment/schema";

const T = {
  pt: {
    title: "Etapas da matrícula",
    negOpen: "Abrir e aceitar a negociação",
    negWait:
      "A escola está preparando a sua ficha de negociação. Você recebe o link por e-mail.",
    docsIntro:
      "Envie cada documento (PDF ou foto do celular, até 15 MB). Eles vão direto para a pasta do aluno na escola.",
    send: "Enviar",
    sendMore: "Enviar outro arquivo",
    sending: "Enviando…",
    na: "Não se aplica",
    undoNa: "Desfazer",
    naDone: 'Marcado como "não se aplica".',
    received: "Recebido",
    progress: (a: number, b: number) => `${a} de ${b} documentos resolvidos`,
    anLocked:
      "O agendamento da anamnese abre quando a escola enviar o contrato para o seu e-mail.",
    anOpen:
      "Escolha o dia e o horário da anamnese (conversa com a psicóloga da escola). Os dados do aluno já vão preenchidos.",
    anBooked: (w: string, p: string) =>
      `Anamnese marcada para ${w}, com ${p}. Para remarcar, fale com a secretaria.`,
    anDone: "Anamnese realizada.",
    anBookedPlain:
      "Anamnese já combinada com a escola. Para remarcar, fale com a secretaria.",
    sNeg: "Negociação",
    sDocs: "Documentos",
    sF1: "Ficha do Estudante",
    sF2: "Saúde e Rotina",
    sContrato: "Contrato",
    sAn: "Anamnese",
    docsDone: "Etapa concluída: documentos enviados. Muito bem!",
    goF1: "Agora preencha a Ficha do Estudante.",
    btnF1: "Preencher a Ficha do Estudante",
    f1Done: "Ficha do Estudante concluída.",
    goF2: "Agora preencha a Ficha de Saúde e Rotina.",
    btnF2: "Preencher a Ficha de Saúde e Rotina",
    f2Done: "Fichas concluídas: seus dados foram enviados.",
    waitContract:
      "Agora o seu contrato será elaborado. Aguarde o envio do contrato no seu e-mail: com ele, o agendamento da anamnese abre aqui.",
    sDev: "Devolutiva",
    devOpen:
      "Anamnese e prova de sondagem concluídas. Agora escolha o dia e o horário da devolutiva com a psicóloga: 30 minutos, online, pelo Google Meet.",
    devBooked: (w: string, p: string) =>
      `Devolutiva marcada para ${w}, com ${p}. É online, pelo Google Meet.`,
    devBookedPlain: "Devolutiva marcada. É online, pelo Google Meet.",
    devMeet: "Entrar na reunião (Google Meet)",
    devMeetSoon: "O link da reunião chega por e-mail e WhatsApp.",
    devDone: "Devolutiva realizada. Matrícula concluída: seja bem-vindo(a)!",
    devWait:
      "Depois da anamnese e da prova de sondagem, a devolutiva abre aqui para você agendar.",
    seeDocs: "Ver documentos enviados",
    hideDocs: "Esconder documentos",
    later: "Ainda não foi emitido pela escola anterior",
    laterWarn:
      "Sem problema. Esse documento costuma sair no fim de dezembro ou em janeiro. Não se esqueça de cobrar da escola anterior. Esse documento é indispensável para o andamento escolar do(a) estudante.",
    laterTerm: (d: string) =>
      `Declaro ciência de que a transferência definitiva (histórico escolar) ainda não foi emitida pela escola anterior e de que tenho até ${d} para entregá-la. Vou enviá-la por este mesmo link.`,
    laterAgree: "Li e concordo",
    laterConfirm: "Confirmar",
    laterCancel: "Voltar",
    laterSet: (d: string) =>
      `Prazo de entrega: até ${d}. Quando a escola anterior emitir, envie por aqui.`,
    moreInfo: "Mais informações",
  },
  en: {
    title: "Enrollment steps",
    negOpen: "Open and accept the negotiation",
    negWait:
      "The school is preparing your negotiation form. You will receive the link by e-mail.",
    docsIntro:
      "Upload each document (PDF or a phone photo, up to 15 MB). They go straight to the student's folder at school.",
    send: "Upload",
    sendMore: "Upload another file",
    sending: "Uploading…",
    na: "Not applicable",
    undoNa: "Undo",
    naDone: 'Marked as "not applicable".',
    received: "Received",
    progress: (a: number, b: number) => `${a} of ${b} documents done`,
    anLocked:
      "Booking the intake interview opens once the school e-mails you the contract.",
    anOpen:
      "Choose the day and time of the intake interview (a talk with the school psychologist). The student's details are already filled in.",
    anBooked: (w: string, p: string) =>
      `Intake interview booked for ${w}, with ${p}. To reschedule, contact the school office.`,
    anDone: "Intake interview done.",
    anBookedPlain:
      "Intake interview already arranged with the school. To reschedule, contact the school office.",
    sNeg: "Negotiation",
    sDocs: "Documents",
    sF1: "Student Form",
    sF2: "Health and Routine",
    sContrato: "Contract",
    sAn: "Intake interview",
    docsDone: "Step complete: documents uploaded. Well done!",
    goF1: "Now fill in the Student Form.",
    btnF1: "Fill in the Student Form",
    f1Done: "Student Form complete.",
    goF2: "Now fill in the Health and Routine Form.",
    btnF2: "Fill in the Health and Routine Form",
    f2Done: "Forms complete: your information has been sent.",
    waitContract:
      "Your contract will now be prepared. Watch your e-mail for it: once it arrives, booking the intake interview opens here.",
    sDev: "Feedback meeting",
    devOpen:
      "Intake interview and placement test done. Now choose the day and time of the feedback meeting with the psychologist: 30 minutes, online, on Google Meet.",
    devBooked: (w: string, p: string) =>
      `Feedback meeting booked for ${w}, with ${p}. It is online, on Google Meet.`,
    devBookedPlain: "Feedback meeting booked. It is online, on Google Meet.",
    devMeet: "Join the meeting (Google Meet)",
    devMeetSoon: "The meeting link will arrive by e-mail and WhatsApp.",
    devDone: "Feedback meeting done. Enrollment complete: welcome!",
    devWait:
      "After the intake interview and the placement test, the feedback meeting opens here for booking.",
    seeDocs: "Show uploaded documents",
    hideDocs: "Hide documents",
    later: "Not yet issued by the previous school",
    laterWarn:
      "No problem. This document is usually issued in late December or January. Remember to ask the previous school for it. It is essential for the student's school records.",
    laterTerm: (d: string) =>
      `I acknowledge that the final transfer document (school transcript) has not yet been issued by the previous school and that I have until ${d} to hand it in. I will upload it through this same link.`,
    laterAgree: "I have read and agree",
    laterConfirm: "Confirm",
    laterCancel: "Back",
    laterSet: (d: string) =>
      `Deadline: ${d}. Once the previous school issues it, upload it here.`,
    moreInfo: "More information",
  },
};

/**
 * Caminho da família no link: mapa de etapas no topo (como na Central de
 * Agendamentos) e, embaixo, só o que vale agora: negociação, documentos, o
 * aviso de etapa concluída com o botão para a próxima ficha, a espera do
 * contrato ou o agendamento da anamnese.
 */
export function FamilyJourney({
  token,
  childId,
  journey,
  lang,
  onChange,
  formId,
  submitted,
}: {
  token: string;
  childId: string;
  journey: Journey;
  lang: Lang;
  onChange: (j: Journey) => void;
  /** Ficha desta página (cadastro_matricula ou ficha_estudante). */
  formId: string;
  /** Envios das fichas desta criança. */
  submitted: Record<string, string>;
}) {
  const t = T[lang];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDocs, setShowDocs] = useState(false);
  const [infoOpen, setInfoOpen] = useState<string | null>(null);
  const [deferOpen, setDeferOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const neg = journey.negotiation;
  const negPending = Boolean(neg && neg.status !== "aceita");
  const done = journey.docs.filter(
    (d) => d.state !== "pendente" || d.deferredAt,
  ).length;
  const released = journey.released && !negPending;
  const f1 = Boolean(submitted.cadastro_matricula);
  const f2 = Boolean(submitted.ficha_estudante);
  const an = journey.anamnese;
  const dev = journey.devolutiva;
  // Anamnese aberta (contrato enviado ou liberada pela equipe): só ela importa
  // agora. As etapas anteriores contam como resolvidas, mesmo feitas fora do
  // link (matrículas que chegaram em andamento, fichas em papel).
  const ahead = an.state !== "locked";
  const loadDates = useCallback(
    (m: string) => familyAnamneseDates(token, childId, m),
    [token, childId],
  );
  const loadSlots = useCallback(
    (d: string) => familyAnamneseSlots(token, childId, d),
    [token, childId],
  );
  const loadDevDates = useCallback(
    (m: string) => familyDevolutivaDates(token, childId, m),
    [token, childId],
  );
  const loadDevSlots = useCallback(
    (d: string) => familyDevolutivaSlots(token, childId, d),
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

  async function defer() {
    setBusy("defer");
    setError(null);
    const r = await deferTransfer(token, childId).catch(() => null);
    if (!r?.ok) setError(r?.error ?? "Erro.");
    else {
      setDeferOpen(false);
      if (r.journey) onChange(r.journey);
    }
    setBusy(null);
  }

  type St = "ok" | "now" | "todo";
  const steps: { key: string; label: string; state: St }[] = [
    ...(neg
      ? [
          {
            key: "neg",
            label: t.sNeg,
            state: (negPending ? "now" : "ok") as St,
          },
        ]
      : []),
    {
      key: "docs",
      label: t.sDocs,
      state: ahead || released ? "ok" : negPending ? "todo" : "now",
    },
    {
      key: "f1",
      label: t.sF1,
      state: ahead || f1 ? "ok" : released ? "now" : "todo",
    },
    {
      key: "f2",
      label: t.sF2,
      state: ahead || f2 ? "ok" : released && f1 ? "now" : "todo",
    },
    {
      key: "contrato",
      label: t.sContrato,
      state: ahead || journey.contrato ? "ok" : f1 && f2 ? "now" : "todo",
    },
    {
      key: "an",
      label: t.sAn,
      state:
        an.state === "done"
          ? "ok"
          : an.state === "open" || an.state === "booked"
            ? "now"
            : "todo",
    },
    ...(dev.state === "na"
      ? []
      : [
          {
            key: "dev",
            label: t.sDev,
            state: (dev.state === "done"
              ? "ok"
              : dev.state === "open" || dev.state === "booked"
                ? "now"
                : "todo") as St,
          },
        ]),
  ];

  /** Botão para uma ficha: rola até ela se for esta página; senão, abre a outra. */
  const formButton = (target: string, label: string) => {
    const here = target === formId;
    const href = here
      ? "#ficha"
      : // Leva o filho junto: sem isso a outra página abre no primeiro filho.
        `/matricula/${token}${FORM_PATH[target] ?? ""}?filho=${encodeURIComponent(childId)}`;
    return (
      <a
        href={href}
        className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white"
      >
        {label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    );
  };
  const doneBanner = (
    title: string,
    next?: string,
    button?: React.ReactNode,
  ) => (
    <div className="grid gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <p className="flex items-center gap-2 font-semibold text-emerald-800">
        <Check className="h-5 w-5" aria-hidden="true" /> {title}
      </p>
      {next && <p className="text-sm text-neutral-800">{next}</p>}
      {button}
    </div>
  );

  const docList = (
    <div className="grid gap-2">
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
                {d.info && (
                  <button
                    type="button"
                    onClick={() =>
                      setInfoOpen(infoOpen === d.key ? null : d.key)
                    }
                    aria-expanded={infoOpen === d.key}
                    aria-label={t.moreInfo}
                    title={t.moreInfo}
                    className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full align-middle text-primary"
                  >
                    <Info className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                {d.hint && (
                  <span className="block text-xs text-neutral-600">
                    {d.hint}
                  </span>
                )}
                {d.info && infoOpen === d.key && (
                  <span className="mt-1 block rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
                    {d.info}
                  </span>
                )}
              </span>
              {d.state === "feito" && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                  <Check className="h-3 w-3" aria-hidden="true" /> {t.received}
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
                {d.later &&
                  d.state === "pendente" &&
                  !d.deferredAt &&
                  !deferOpen && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => {
                        setAgree(false);
                        setDeferOpen(true);
                      }}
                      className="min-h-10 rounded-lg border border-neutral-300 px-3 text-sm text-neutral-700"
                    >
                      {t.later}
                    </button>
                  )}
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
            {d.later && d.state === "pendente" && d.deferredAt && (
              <span className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                {t.laterSet(d.deadline ?? "")}
              </span>
            )}
            {d.later &&
              d.state === "pendente" &&
              !d.deferredAt &&
              deferOpen && (
                <span className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  <span>{t.laterWarn}</span>
                  <span className="rounded-md bg-white p-2 text-neutral-800">
                    {t.laterTerm(d.deadline ?? "")}
                  </span>
                  <label className="inline-flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={agree}
                      onChange={(e) => setAgree(e.target.checked)}
                      className="h-5 w-5"
                    />
                    {t.laterAgree}
                  </label>
                  <span className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!agree || busy !== null}
                      onClick={() => void defer()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {busy === "defer" && (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      )}
                      {t.laterConfirm}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => setDeferOpen(false)}
                      className="min-h-10 rounded-lg border border-neutral-300 px-3 text-sm text-neutral-700"
                    >
                      {t.laterCancel}
                    </button>
                  </span>
                </span>
              )}
          </li>
        ))}
      </ul>
    </div>
  );

  // O que vale agora (uma coisa só).
  let now: React.ReactNode;
  // Com a anamnese aberta, pula direto para ela (último bloco).
  if (!ahead && negPending)
    now = (
      <p className="text-sm text-neutral-700">
        {neg?.token ? (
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
    );
  else if (!ahead && !released)
    now = (
      <>
        <p className="text-sm font-medium text-neutral-800">
          {t.progress(done, journey.docs.length)}
        </p>
        {docList}
      </>
    );
  else if (!ahead && !f1)
    now = doneBanner(
      t.docsDone,
      t.goF1,
      formButton("cadastro_matricula", t.btnF1),
    );
  else if (!ahead && !f2)
    now = doneBanner(t.f1Done, t.goF2, formButton("ficha_estudante", t.btnF2));
  else if (!ahead) now = doneBanner(t.f2Done, t.waitContract);
  else
    now = (
      <div className="text-sm text-neutral-700">
        {an.state === "done" ? (
          dev.state === "na" ? (
            t.anDone
          ) : dev.state === "done" ? (
            t.devDone
          ) : dev.state === "booked" ? (
            <div className="grid gap-2">
              <p>
                {dev.startsAt
                  ? t.devBooked(
                      new Date(dev.startsAt).toLocaleString(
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
                      dev.psychologist ?? "",
                    )
                  : t.devBookedPlain}
              </p>
              {dev.meetUrl ? (
                <a
                  href={dev.meetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white"
                >
                  {t.devMeet}
                </a>
              ) : (
                <p className="text-neutral-600">{t.devMeetSoon}</p>
              )}
            </div>
          ) : dev.state === "open" ? (
            <div className="grid gap-2">
              <p>{t.devOpen}</p>
              <AnamnesePicker
                lang={lang}
                loadDates={loadDevDates}
                loadSlots={loadDevSlots}
                onBook={async (slotId) => {
                  const r = await familyBookDevolutiva(token, childId, slotId);
                  if (r.ok && r.journey) onChange(r.journey);
                  return r;
                }}
              />
            </div>
          ) : (
            <>
              {t.anDone} {t.devWait}
            </>
          )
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
    );

  return (
    <section
      className="grid gap-4 rounded-2xl border border-neutral-200 bg-white p-5"
      aria-label={t.title}
    >
      <h2 className="text-lg text-primary">{t.title}</h2>
      <ol className="flex flex-wrap gap-x-4 gap-y-2">
        {steps.map((s, i) => (
          <li
            key={s.key}
            aria-current={s.state === "now" ? "step" : undefined}
            className={
              "flex items-center gap-1.5 text-sm " +
              (s.state === "now"
                ? "font-semibold text-primary"
                : s.state === "ok"
                  ? "text-emerald-800"
                  : "text-neutral-500")
            }
          >
            <span
              className={
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold " +
                (s.state === "ok"
                  ? "bg-emerald-600 text-white"
                  : s.state === "now"
                    ? "bg-primary text-white"
                    : "bg-neutral-200 text-neutral-600")
              }
              aria-hidden="true"
            >
              {s.state === "ok" ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            {s.label}
          </li>
        ))}
      </ol>
      {now}
      {released && (
        <div className="grid gap-2">
          <button
            type="button"
            onClick={() => setShowDocs(!showDocs)}
            aria-expanded={showDocs}
            className="w-fit text-sm font-semibold text-primary underline"
          >
            {showDocs
              ? t.hideDocs
              : `${t.seeDocs} (${done}/${journey.docs.length})`}
          </button>
          {showDocs && docList}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
