"use client";

import { FamilyJourney } from "./FamilyJourney";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Paperclip,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FORM1 } from "@/lib/enrollment/form1";
import { FORMS, formAnswers } from "@/lib/enrollment/forms";
import {
  saveChild,
  saveFamily,
  submitChild,
  uploadDoc,
  type FamilyView,
} from "@/lib/enrollment/public";
import {
  NA_VALUE,
  sectionErrors,
  visible,
  type Answers,
  type Field,
  type Lang,
  type Section,
  type Text,
} from "@/lib/enrollment/schema";
type Child = FamilyView["children"][number];

const UI = {
  pt: {
    child: "Criança",
    family: "Vale para todos os filhos",
    prev: "Voltar",
    next: "Continuar",
    send: "Enviar ficha",
    saving: "Salvando…",
    saved: "Salvo",
    saveError: "Não salvou. Confira a internet.",
    step: (a: number, b: number) => `Seção ${a} de ${b}`,
    sent: (d: string) => `Ficha enviada em ${d}.`,
    sentOther:
      "Para matricular outro filho, fale com a escola: ele entra neste mesmo link, com os dados da família já preenchidos.",
    required: "obrigatória",
    choose: "Escolha",
    attach: "Anexar arquivo",
    attached: "Arquivo anexado",
    cepHint: "Digite o CEP: o endereço é preenchido sozinho.",
    fixFirst: "Responda as perguntas marcadas para continuar.",
    na: "Não se aplica",
  },
  en: {
    child: "Child",
    family: "Applies to all children",
    prev: "Back",
    next: "Continue",
    send: "Submit form",
    saving: "Saving…",
    saved: "Saved",
    saveError: "Not saved. Check your connection.",
    step: (a: number, b: number) => `Section ${a} of ${b}`,
    sent: (d: string) => `Form submitted on ${d}.`,
    sentOther:
      "To enroll another child, contact the school: they will be added to this same link, with the family details already filled in.",
    required: "required",
    choose: "Choose",
    attach: "Attach file",
    attached: "File attached",
    cepHint: "Type the zip code: the address fills in automatically.",
    fixFirst: "Answer the highlighted questions to continue.",
    na: "Not applicable",
  },
};

/**
 * staff: aberto pela equipe (card do pipeline Matrículas → Ficha 1 / Ficha 2). Deixa
 * editar mesmo a ficha já enviada; as mudanças salvam sozinhas, sem reenviar o
 * comprovante para a família.
 */
export function EnrollmentApp({
  token,
  initial,
  staff = false,
  formId = FORM1.id,
}: {
  token: string;
  initial: FamilyView;
  staff?: boolean;
  formId?: string;
}) {
  const FORM = FORMS[formId] ?? FORM1;
  const [lang, setLang] = useState<Lang>("pt");
  const [family, setFamily] = useState<Answers>(initial.family);
  const [children, setChildren] = useState<Child[]>(initial.children);
  const [active, setActive] = useState<string | null>(
    initial.children[0]?.id ?? null,
  );
  const [step, setStep] = useState(0);
  // Vindo do botão "próxima ficha" de um filho (?filho=<id>): abre nele.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("filho");
    if (id && initial.children.some((c) => c.id === id)) setActive(id);
  }, [initial.children]);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const ui = UI[lang];

  const child = children.find((c) => c.id === active) ?? null;
  const answers: Answers = useMemo(
    () => formAnswers(FORM.id, family, child?.data ?? {}),
    [FORM.id, family, child],
  );
  const sections = FORM.sections;
  const section = sections[step]!;
  const submittedAt = child?.submitted[FORM.id];
  // Caminho da família: as fichas só abrem depois da negociação e dos documentos (a equipe pode liberar).
  const path = child?.journey;
  const locked =
    !staff &&
    Boolean(
      path &&
      (!path.released ||
        (path.negotiation && path.negotiation.status !== "aceita")),
    );

  // Gravação automática, agrupada (meio segundo depois da última mudança).
  const pending = useRef<{
    fam: Record<string, unknown>;
    child: Record<string, unknown>;
  }>({ fam: {}, child: {} });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(async () => {
    const { fam, child: ch } = pending.current;
    pending.current = { fam: {}, child: {} };
    if (!Object.keys(fam).length && !Object.keys(ch).length) return;
    setStatus("saving");
    const results = await Promise.all([
      Object.keys(fam).length
        ? saveFamily(token, FORM.id, fam)
        : Promise.resolve({ ok: true as const }),
      Object.keys(ch).length && active
        ? saveChild(token, FORM.id, active, ch)
        : Promise.resolve({ ok: true as const }),
    ]).catch(() => [{ ok: false as const, error: "" }]);
    setStatus(results.every((r) => r.ok) ? "saved" : "error");
  }, [token, active, FORM.id]);

  function set(field: Field, value: Answers[string]) {
    const level = section.level;
    if (level === "familia") {
      setFamily((f) => ({ ...f, [field.id]: value }));
      pending.current.fam[field.id] = value;
    } else {
      setChildren((cs) =>
        cs.map((c) =>
          c.id === active
            ? {
                ...c,
                data: {
                  ...c.data,
                  [FORM.id]: { ...(c.data[FORM.id] ?? {}), [field.id]: value },
                },
              }
            : c,
        ),
      );
      pending.current.child[field.id] = value;
    }
    setErrors((e) => {
      if (!e.has(field.id)) return e;
      const n = new Set(e);
      n.delete(field.id);
      return n;
    });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  }

  // CEP: preenche o endereço do mesmo bloco (família, mãe, pai, financeiro).
  async function cepLookup(field: Field, raw: string) {
    const cep = raw.replace(/\D/g, "");
    if (cep.length !== 8) return;
    const prefix = field.id.slice(0, -"cep".length);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = (await res.json()) as {
        erro?: boolean;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
      };
      if (j.erro) return;
      const fill: [string, string | undefined][] = [
        ["endereco", j.logradouro],
        ["bairro", j.bairro],
        ["cidade", j.localidade],
        ["uf", j.uf],
      ];
      for (const [k, v] of fill) {
        const f = section.fields.find((x) => x.id === `${prefix}${k}`);
        if (f && v && !answers[f.id]) set(f, v);
      }
    } catch {
      // sem internet ou serviço fora: a família digita.
    }
  }

  async function go(delta: number) {
    if (delta > 0) {
      const errs = sectionErrors(section, answers, lang);
      if (errs.length) {
        setErrors(new Set(errs.map((e) => e.field)));
        setMessage(ui.fixFirst);
        return;
      }
    }
    await flush();
    setErrors(new Set());
    setMessage(null);
    setStep((s) => Math.min(Math.max(s + delta, 0), sections.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function send() {
    if (!active) return;
    const errs = sectionErrors(section, answers, lang);
    if (errs.length) {
      setErrors(new Set(errs.map((e) => e.field)));
      setMessage(ui.fixFirst);
      return;
    }
    setSending(true);
    await flush();
    const res = await submitChild(token, FORM.id, active, lang).catch(() => ({
      ok: false as const,
      error: ui.saveError,
    }));
    setSending(false);
    if (res.ok) {
      const now = new Date().toISOString();
      setChildren((cs) =>
        cs.map((c) =>
          c.id === active
            ? { ...c, submitted: { ...c.submitted, [FORM.id]: now } }
            : c,
        ),
      );
      setMessage(null);
      return;
    }
    setMessage(res.error);
    if ("sections" in res && res.sections.length) {
      const first = sections.findIndex((s) => s.id === res.sections[0]!.id);
      if (first >= 0) setStep(first);
      setErrors(new Set(res.sections.flatMap((s) => s.fields)));
    }
  }

  const childName = (c: Child, i: number) => {
    const n = c.data[FORM.id]?.aluno_nome ?? c.data[FORM1.id]?.aluno_nome;
    return typeof n === "string" && n.trim()
      ? n.trim().replace(/\s+/g, " ")
      : `${ui.child} ${i + 1}`;
  };

  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-4 pb-20 pt-6">
      {staff && (
        <p
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <strong>Modo equipe:</strong> você está editando a ficha da família.
          Cada mudança é salva sozinha
          {submittedAt
            ? " (a ficha já foi enviada; o envio e o comprovante não se repetem)"
            : ""}
          . Feche a aba quando terminar.
        </p>
      )}
      <header className="grid gap-3 rounded-2xl bg-gradient-to-br from-primary to-primary-high p-5 text-white">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium uppercase tracking-wide text-white/80">
            Escola Eccoprime
          </p>
          <div
            role="group"
            aria-label="Idioma / Language"
            className="flex rounded-full bg-white/15 p-0.5 text-sm"
          >
            {(["pt", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                className={
                  "min-h-9 rounded-full px-3 font-medium " +
                  (lang === l ? "bg-white text-primary" : "text-white")
                }
              >
                {l === "pt" ? "Português" : "English"}
              </button>
            ))}
          </div>
        </div>
        <h1 className="text-2xl" style={{ color: "#fff" }}>
          {FORM.title[lang]}
        </h1>
        {step === 0 && !submittedAt && (
          <p className="text-sm text-white/90">{FORM.opening[lang]}</p>
        )}
      </header>

      {children.length > 0 && (
        <nav
          aria-label={ui.child}
          className="flex flex-wrap items-center gap-2"
        >
          {children.map((c, i) => (
            <button
              key={c.id}
              type="button"
              aria-current={c.id === active}
              onClick={async () => {
                await flush();
                setActive(c.id);
                setStep(0);
                setErrors(new Set());
                setMessage(null);
              }}
              className={
                "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium " +
                (c.id === active
                  ? "border-primary bg-primary text-white"
                  : "border-neutral-300 bg-white text-neutral-700")
              }
            >
              {c.submitted[FORM.id] && (
                <Check className="h-4 w-4" aria-hidden="true" />
              )}
              {childName(c, i)}
            </button>
          ))}
        </nav>
      )}

      {child?.journey && !staff && (
        <FamilyJourney
          key={child.id}
          token={token}
          childId={child.id}
          journey={child.journey}
          lang={lang}
          formId={FORM.id}
          submitted={child.submitted}
          onChange={(j) =>
            setChildren((list) =>
              list.map((c) => (c.id === child.id ? { ...c, journey: j } : c)),
            )
          }
        />
      )}

      {child && locked && !submittedAt ? null : child &&
        submittedAt &&
        !staff ? (
        <section className="grid gap-3 rounded-2xl border border-neutral-200 bg-white p-6">
          <p className="flex items-center gap-2 text-lg font-semibold text-primary">
            <Check className="h-5 w-5" aria-hidden="true" />{" "}
            {ui.sent(
              new Date(submittedAt).toLocaleString(
                lang === "pt" ? "pt-BR" : "en-GB",
                { timeZone: "America/Recife" },
              ),
            )}
          </p>
          <p className="text-neutral-700">{FORM.closing[lang]}</p>
          {FORM.id === FORM1.id && (
            <p className="text-sm text-neutral-600">{ui.sentOther}</p>
          )}
        </section>
      ) : child ? (
        <>
          <div id="ficha" className="grid scroll-mt-4 gap-1.5">
            <div className="flex items-center justify-between text-xs text-neutral-600">
              <span>{ui.step(step + 1, sections.length)}</span>
              <span aria-live="polite">
                {status === "saving" ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2
                      className="h-3 w-3 animate-spin"
                      aria-hidden="true"
                    />{" "}
                    {ui.saving}
                  </span>
                ) : status === "saved" ? (
                  ui.saved
                ) : status === "error" ? (
                  <span className="text-red-700">{ui.saveError}</span>
                ) : null}
              </span>
            </div>
            <div
              className="h-1.5 rounded-full bg-neutral-200"
              aria-hidden="true"
            >
              <div
                className="h-1.5 rounded-full bg-primary transition-all"
                style={{ width: `${((step + 1) / sections.length) * 100}%` }}
              />
            </div>
          </div>

          <SectionCard
            section={section}
            answers={answers}
            lang={lang}
            errors={errors}
            onChange={set}
            onCep={cepLookup}
            token={token}
            ui={ui}
          />

          {message && (
            <p role="alert" className="text-sm text-red-700">
              {message}
            </p>
          )}

          <div className="flex justify-between gap-3">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={step === 0}
              className="inline-flex min-h-12 items-center gap-1 rounded-xl border border-neutral-300 bg-white px-4 font-medium text-neutral-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {ui.prev}
            </button>
            {step < sections.length - 1 ? (
              <button
                type="button"
                onClick={() => go(1)}
                className="inline-flex min-h-12 items-center gap-1 rounded-xl bg-primary px-5 font-semibold text-white"
              >
                {ui.next}{" "}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : staff && submittedAt ? (
              <span className="inline-flex min-h-12 items-center text-sm text-neutral-600">
                {status === "saving" ? ui.saving : "Alterações salvas."}
              </span>
            ) : (
              <button
                type="button"
                onClick={send}
                disabled={sending}
                className="min-h-12 rounded-xl bg-primary px-5 font-semibold text-white disabled:opacity-60"
              >
                {sending ? ui.saving : ui.send}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="text-center text-neutral-600">
          <Loader2
            className="mx-auto h-5 w-5 animate-spin"
            aria-hidden="true"
          />
        </p>
      )}
    </div>
  );
}

function SectionCard({
  section,
  answers,
  lang,
  errors,
  onChange,
  onCep,
  token,
  ui,
}: {
  section: Section;
  answers: Answers;
  lang: Lang;
  errors: Set<string>;
  onChange: (f: Field, v: Answers[string]) => void;
  onCep: (f: Field, v: string) => void;
  token: string;
  ui: (typeof UI)["pt"];
}) {
  return (
    <section className="grid gap-5 rounded-2xl border border-neutral-200 bg-white p-5">
      <div className="grid gap-1">
        <h2 className="text-xl text-neutral-900">{section.title[lang]}</h2>
        {section.level === "familia" && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
            <Users className="h-3.5 w-3.5" aria-hidden="true" /> {ui.family}
          </p>
        )}
        {section.intro && (
          <p className="text-sm text-neutral-600">{section.intro[lang]}</p>
        )}
      </div>
      {section.fields
        .filter((f) => visible(f, answers))
        .map((f) => (
          <FieldInput
            key={f.id}
            field={f}
            value={answers[f.id]}
            fixed={f.fixed?.(answers) ?? []}
            locked={f.locked?.(answers) ?? null}
            lang={lang}
            error={errors.has(f.id)}
            onChange={(v) => onChange(f, v)}
            onCep={(v) => onCep(f, v)}
            token={token}
            ui={ui}
          />
        ))}
    </section>
  );
}

function FieldInput({
  field: f,
  value,
  fixed,
  locked,
  lang,
  error,
  onChange,
  onCep,
  token,
  ui,
}: {
  field: Field;
  value: Answers[string];
  /** Opções obrigatórias: marcadas e travadas. */
  fixed: string[];
  locked: Text | null;
  lang: Lang;
  error: boolean;
  onChange: (v: Answers[string]) => void;
  onCep: (v: string) => void;
  token: string;
  ui: (typeof UI)["pt"];
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const id = `f-${f.id}`;
  const str = typeof value === "string" ? value : "";
  const list = Array.isArray(value) ? value : [];
  const box =
    "w-full rounded-xl border bg-white px-3 py-2.5 text-base outline-none focus:border-primary " +
    (error ? "border-red-500" : "border-neutral-300");
  const label = (
    <span className="font-medium text-neutral-900">
      {f.label[lang]}
      {f.required && (
        <span className="text-red-700" aria-label={ui.required}>
          {" "}
          *
        </span>
      )}
      {f.help && (
        <span className="mt-0.5 block text-sm font-normal text-neutral-600">
          {f.help[lang]}
        </span>
      )}
      {f.link && (
        <a
          href={f.link.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="mt-0.5 block text-sm font-semibold text-primary underline"
        >
          {f.link.text[lang]}
        </a>
      )}
    </span>
  );

  if (f.type === "info") {
    return (
      <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm leading-relaxed text-neutral-700">
        {f.label[lang]}
      </p>
    );
  }
  if (f.derived) {
    return (
      <div className="grid gap-1 text-sm">
        <span className="text-neutral-600">{f.label[lang]}</span>
        <span className="font-semibold text-neutral-900">{str || "—"}</span>
      </div>
    );
  }
  if (f.type === "consent") {
    return (
      <label
        className={
          "flex items-start gap-3 rounded-xl border p-3 " +
          (error ? "border-red-500" : "border-neutral-300")
        }
      >
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1 h-5 w-5"
        />
        {label}
      </label>
    );
  }
  if (f.type === "radio" || f.type === "checks") {
    const multi = f.type === "checks";
    return (
      <fieldset className="grid gap-2">
        <legend className="mb-1">{label}</legend>
        <div className="flex flex-wrap gap-2">
          {(f.options ?? []).map((o) => {
            const on = multi ? list.includes(o.value) : str === o.value;
            // Travada: obrigatória (fica marcada) ou, num "radio" com resposta
            // obrigatória, as outras opções.
            const stuck = locked
              ? true
              : multi
                ? fixed.includes(o.value)
                : fixed.length > 0 && !fixed.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                disabled={stuck}
                onClick={() =>
                  onChange(
                    multi
                      ? on
                        ? list.filter((x) => x !== o.value)
                        : [...list, o.value]
                      : o.value,
                  )
                }
                className={
                  "min-h-11 rounded-xl border px-4 text-sm font-medium disabled:cursor-not-allowed " +
                  (stuck && !on ? "opacity-40 " : "") +
                  (on
                    ? "border-primary bg-primary text-white"
                    : error
                      ? "border-red-500 bg-white text-neutral-800"
                      : "border-neutral-300 bg-white text-neutral-800")
                }
              >
                {o.label[lang]}
              </button>
            );
          })}
        </div>
        {locked && <p className="text-sm text-neutral-600">{locked[lang]}</p>}
      </fieldset>
    );
  }
  if (f.type === "file") {
    const name = str.split("|")[1];
    return (
      <div className="grid gap-2">
        {label}
        <label
          className={
            "inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-medium " +
            (error ? "border-red-500" : "border-neutral-300")
          }
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          )}
          {name ? `${ui.attached}: ${name}` : ui.attach}
          <input
            id={id}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setUploading(true);
              setUploadError(null);
              const fd = new FormData();
              fd.append("file", file);
              const r = await uploadDoc(token, fd).catch(() => ({
                ok: false as const,
                error: ui.saveError,
              }));
              setUploading(false);
              if (r.ok) onChange(r.value);
              else setUploadError(r.error);
            }}
          />
        </label>
        {uploadError && <p className="text-sm text-red-700">{uploadError}</p>}
      </div>
    );
  }
  if (f.type === "select") {
    return (
      <label className="grid gap-1.5">
        {label}
        <select
          id={id}
          value={str}
          onChange={(e) => onChange(e.target.value)}
          className={box}
        >
          <option value="">{ui.choose}</option>
          {(f.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label[lang]}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (f.type === "long") {
    const na = Boolean(f.allowNA) && str === NA_VALUE;
    return (
      <div className="grid gap-1.5">
        <label className="grid gap-1.5">
          {label}
          <textarea
            id={id}
            value={na ? "" : str}
            rows={3}
            maxLength={4000}
            disabled={na}
            onChange={(e) => onChange(e.target.value)}
            className={box + (na ? " bg-neutral-100" : "")}
          />
        </label>
        {f.allowNA && (
          <label className="flex w-fit items-center gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={na}
              onChange={(e) => onChange(e.target.checked ? NA_VALUE : "")}
              className="h-5 w-5"
            />
            {ui.na}
          </label>
        )}
      </div>
    );
  }
  const inputType =
    f.type === "date"
      ? "date"
      : f.type === "email"
        ? "email"
        : f.type === "phone"
          ? "tel"
          : "text";
  const mode =
    f.type === "cep" || f.type === "cpf"
      ? "numeric"
      : f.type === "phone"
        ? "tel"
        : undefined;
  return (
    <label className="grid gap-1.5">
      {label}
      {f.type === "cep" && (
        <span className="text-xs text-neutral-500">{ui.cepHint}</span>
      )}
      <input
        id={id}
        type={inputType}
        inputMode={mode}
        value={str}
        maxLength={300}
        autoComplete={
          f.type === "email" ? "email" : f.type === "phone" ? "tel" : "off"
        }
        onChange={(e) => {
          onChange(e.target.value);
          if (f.type === "cep") onCep(e.target.value);
        }}
        className={box}
      />
    </label>
  );
}
