"use client";

import clsx from "clsx";
import { CheckCircle2, CircleAlert, HeartHandshake, Plus, Trash2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import Modal, { fieldInput, fieldLabel } from "@/components/salas/Modal";
import {
  psiAddContact,
  psiClose,
  psiRemoveContact,
  psiStart,
  type BuscaView,
  type StudentOption,
} from "@/lib/psicologia/actions";
import { CHANNELS, GOAL, progressOf } from "@/lib/psicologia/busca";

const SCHOOL_TZ = "America/Recife";
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: SCHOOL_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
const br = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const channelLabel = (k: string) => CHANNELS.find((c) => c.key === k)?.label ?? k;

export default function BuscaAtivaPsi({
  students,
  buscas,
  error,
  today,
}: {
  students: StudentOption[];
  buscas: BuscaView[];
  error: string | null;
  today: string;
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [contactFor, setContactFor] = useState<BuscaView | null>(null);
  const [closing, setClosing] = useState<BuscaView | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const open = buscas.filter((b) => !b.closedAt);
  const closed = buscas.filter((b) => b.closedAt);
  const openIds = new Set(open.map((b) => b.studentId));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold text-primary">Busca ativa da psicologia</h1>
          <p className="mt-1 max-w-2xl text-sm text-secondary">
            {GOAL} contatos em que se conseguiu falar com o aluno ou a família, idealmente em {GOAL} dias úteis
            seguidos. Tentativa sem sucesso fica registrada, mas não conta. Registros visíveis só para quem tem o
            acesso Psicologia.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStarting(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primary-high"
        >
          <Plus className="h-4 w-4" /> Iniciar busca ativa
        </button>
      </div>

      {error && <p className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}

      {open.length === 0 ? (
        <div className="rounded-2xl border border-black/5 bg-surface-lowest p-10 text-center text-sm text-secondary shadow-premium-soft">
          <HeartHandshake className="mx-auto mb-2 h-8 w-8 text-secondary" aria-hidden="true" />
          Nenhuma busca ativa em andamento.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {open.map((b) => (
            <BuscaCard
              key={b.id}
              b={b}
              today={today}
              onContact={() => setContactFor(b)}
              onClose={() => setClosing(b)}
              onChanged={() => router.refresh()}
            />
          ))}
        </div>
      )}

      {closed.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowClosed((v) => !v)}
            className="text-sm font-semibold text-secondary hover:text-primary"
          >
            {showClosed ? "Ocultar" : "Ver"} encerradas nos últimos 60 dias ({closed.length})
          </button>
          {showClosed && (
            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              {closed.map((b) => (
                <BuscaCard key={b.id} b={b} today={today} onChanged={() => router.refresh()} />
              ))}
            </div>
          )}
        </div>
      )}

      <StartModal
        open={starting}
        students={students.filter((s) => !openIds.has(s.id))}
        onClose={() => setStarting(false)}
        onDone={() => router.refresh()}
      />
      <ContactModal
        busca={contactFor}
        today={today}
        onClose={() => setContactFor(null)}
        onDone={() => router.refresh()}
      />
      <CloseModal busca={closing} onClose={() => setClosing(null)} onDone={() => router.refresh()} />
    </div>
  );
}

function BuscaCard({
  b,
  today,
  onContact,
  onClose,
  onChanged,
}: {
  b: BuscaView;
  today: string;
  onContact?: () => void;
  onClose?: () => void;
  onChanged: () => void;
}) {
  const start = dayOf(b.startedAt);
  const p = progressOf(start, b.contacts, today);
  const isOpen = !b.closedAt;
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(id: string) {
    if (!confirm("Apagar este contato?")) return;
    setBusy(id);
    const r = await psiRemoveContact(id);
    setBusy(null);
    if (!r.ok) alert(r.error);
    onChanged();
  }

  return (
    <div className="rounded-2xl border border-black/5 bg-surface-lowest p-5 shadow-premium-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-headline text-lg font-bold text-primary">{b.studentName}</p>
          <p className="text-xs text-secondary">
            {b.roomName || "sem turma"} · iniciada em {br(start)}
            {b.startedBy && ` por ${b.startedBy}`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-headline text-2xl font-bold text-primary">
            {p.done}/{GOAL}
          </p>
          <p className="text-[11px] text-secondary">contatos</p>
        </div>
      </div>

      <div className="mt-3 flex gap-1" aria-hidden="true">
        {Array.from({ length: GOAL }, (_, i) => (
          <span key={i} className={clsx("h-2 flex-1 rounded-full", i < p.done ? "bg-success" : "bg-surface-medium")} />
        ))}
      </div>

      {isOpen ? (
        <p
          className={clsx(
            "mt-3 flex items-center gap-1.5 text-sm",
            p.behind > 0 ? "font-semibold text-warning" : "text-secondary",
          )}
        >
          {p.behind > 0 && <CircleAlert className="h-4 w-4" aria-hidden="true" />}
          Dia {p.day} do protocolo
          {p.behind > 0 && ` · ${p.behind} dia${p.behind > 1 ? "s" : ""} útil${p.behind > 1 ? "eis" : ""} sem contato`}
        </p>
      ) : (
        <p className="mt-3 text-sm text-secondary">
          Encerrada em {br(dayOf(b.closedAt!))}
          {b.closedBy && ` por ${b.closedBy}`}: {b.closeReason}
        </p>
      )}

      {b.contacts.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-surface-medium pt-3">
          {b.contacts.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              {c.reached ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Conseguiu falar" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-secondary" aria-label="Não conseguiu falar" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-primary">
                  <strong>{br(c.date)}</strong> · {channelLabel(c.channel)}
                  {c.withWhom && ` · ${c.withWhom}`}
                  {!c.reached && <span className="text-secondary"> (não conta)</span>}
                </p>
                {c.note && <p className="whitespace-pre-wrap text-secondary">{c.note}</p>}
                {c.by && <p className="text-[11px] text-secondary">por {c.by}</p>}
              </div>
              {isOpen && (
                <button
                  type="button"
                  onClick={() => remove(c.id)}
                  disabled={busy === c.id}
                  title="Apagar contato"
                  aria-label="Apagar contato"
                  className="rounded p-1 text-secondary hover:text-danger disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {isOpen && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onContact}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-white hover:bg-primary-high"
          >
            <Plus className="h-4 w-4" /> Registrar contato
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-surface-medium px-3 py-1.5 text-sm text-secondary hover:text-primary"
          >
            Encerrar
          </button>
        </div>
      )}
    </div>
  );
}

function StartModal({
  open,
  students,
  onClose,
  onDone,
}: {
  open: boolean;
  students: StudentOption[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string>("");
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const list = useMemo(() => {
    const n = norm(q.trim());
    return (n ? students.filter((s) => norm(`${s.name} ${s.room}`).includes(n)) : students).slice(0, 50);
  }, [q, students]);

  return (
    <Modal
      open={open}
      title="Iniciar busca ativa"
      submitLabel="Iniciar"
      onClose={() => {
        setQ("");
        setPicked("");
        onClose();
      }}
      onSubmit={async () => {
        if (!picked) throw new Error("Escolha o aluno.");
        const r = await psiStart(picked);
        if (!r.ok) throw new Error(r.error);
        setQ("");
        setPicked("");
        onDone();
      }}
    >
      <label className={fieldLabel} htmlFor="psi-q">
        Aluno
      </label>
      <input
        id="psi-q"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Digite o nome ou a turma"
        className={fieldInput}
      />
      <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-surface-medium">
        {list.length === 0 ? (
          <p className="p-3 text-sm text-secondary">Nenhum aluno encontrado.</p>
        ) : (
          list.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setPicked(s.id)}
              className={clsx(
                "flex w-full items-center justify-between px-3 py-2 text-left text-sm",
                picked === s.id ? "bg-primary text-white" : "hover:bg-surface-low",
              )}
            >
              <span>{s.name}</span>
              <span className={clsx("text-xs", picked === s.id ? "text-white/80" : "text-secondary")}>{s.room}</span>
            </button>
          ))
        )}
      </div>
      <p className="mt-2 text-xs text-secondary">
        Alunos ativos da Gestão de Vila. Quem já tem busca aberta não aparece.
      </p>
    </Modal>
  );
}

function ContactModal({
  busca,
  today,
  onClose,
  onDone,
}: {
  busca: BuscaView | null;
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [date, setDate] = useState(today);
  const [channel, setChannel] = useState("ligacao");
  const [withWhom, setWithWhom] = useState("");
  const [reached, setReached] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const reset = () => {
    setDate(today);
    setChannel("ligacao");
    setWithWhom("");
    setReached(null);
    setNote("");
  };

  return (
    <Modal
      open={busca !== null}
      title={busca ? `Contato · ${busca.studentName}` : "Contato"}
      onClose={() => {
        reset();
        onClose();
      }}
      onSubmit={async () => {
        if (!busca) return;
        if (reached === null) throw new Error("Diga se conseguiu falar.");
        const r = await psiAddContact(busca.id, { date, channel, withWhom, reached, note });
        if (!r.ok) throw new Error(r.error);
        if (r.closed) alert(`${GOAL}º contato registrado: a busca ativa foi encerrada.`);
        reset();
        onDone();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={fieldLabel} htmlFor="psi-date">
            Data
          </label>
          <input
            id="psi-date"
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className={fieldInput}
          />
        </div>
        <div>
          <label className={fieldLabel} htmlFor="psi-ch">
            Meio
          </label>
          <select id="psi-ch" value={channel} onChange={(e) => setChannel(e.target.value)} className={fieldInput}>
            {CHANNELS.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-4">
        <label className={fieldLabel} htmlFor="psi-who">
          Com quem
        </label>
        <input
          id="psi-who"
          value={withWhom}
          onChange={(e) => setWithWhom(e.target.value)}
          placeholder="Aluno, mãe, pai…"
          className={fieldInput}
        />
      </div>
      <fieldset className="mt-4">
        <legend className={fieldLabel}>Conseguiu falar?</legend>
        <div className="flex gap-2">
          {[
            { v: true, label: "Sim (conta)" },
            { v: false, label: "Não (só registra)" },
          ].map((o) => (
            <button
              key={String(o.v)}
              type="button"
              onClick={() => setReached(o.v)}
              className={clsx(
                "flex-1 rounded-lg border px-3 py-2 text-sm font-semibold",
                reached === o.v ? "border-primary bg-primary text-white" : "border-surface-medium text-secondary",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="mt-4">
        <label className={fieldLabel} htmlFor="psi-note">
          Observação
        </label>
        <textarea
          id="psi-note"
          value={note}
          maxLength={1000}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
          className={fieldInput}
        />
      </div>
    </Modal>
  );
}

function CloseModal({
  busca,
  onClose,
  onDone,
}: {
  busca: BuscaView | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={busca !== null}
      title={busca ? `Encerrar · ${busca.studentName}` : "Encerrar"}
      submitLabel="Encerrar"
      submitTone="danger"
      onClose={() => {
        setReason("");
        onClose();
      }}
      onSubmit={async () => {
        if (!busca) return;
        const r = await psiClose(busca.id, reason);
        if (!r.ok) throw new Error(r.error);
        setReason("");
        onDone();
      }}
    >
      <label className={fieldLabel} htmlFor="psi-reason">
        Motivo
      </label>
      <input
        id="psi-reason"
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Aluno voltou, encaminhado…"
        className={fieldInput}
      />
    </Modal>
  );
}
