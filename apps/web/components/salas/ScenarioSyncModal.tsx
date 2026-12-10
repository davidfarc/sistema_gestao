"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";

import { useSalasWrite } from "@/lib/salas/SalasContext";
import { applyActivesoftSync, type ActivesoftStudent } from "@/lib/salas/activesoft";
import { sameId, sortRooms } from "@/lib/salas/logic";
import { BRING_ROOM, planScenarioSync, resolveScenarioSync, type ScenarioSyncPlan, type SyncPending } from "@/lib/salas/scenario";
import type { Room, Student } from "@/lib/salas/types";

// Atualização pelo ActiveSoft DENTRO de um cenário de planejamento. A pessoa
// escolhe o que atualizar: só os alunos (as salas e os remanejamentos ficam) ou
// alunos e salas (volta a ser igual ao ActiveSoft). No primeiro caso, o que o
// sistema não decide sozinho vira pendência, resolvida aluno por aluno.

type Mode = "alunos" | "tudo";

const selectCls = "w-full bg-surface-low border border-surface-medium text-primary rounded-lg px-2 py-1.5 text-sm";

export default function ScenarioSyncModal({
  open,
  year,
  students,
  rooms,
  onClose,
}: {
  open: boolean;
  year: string;
  students: Student[];
  rooms: Room[];
  onClose: () => void;
}) {
  const write = useSalasWrite();
  const [mode, setMode] = useState<Mode>("alunos");
  const [incoming, setIncoming] = useState<ActivesoftStudent[] | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [markMissing, setMarkMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode("alunos");
      setIncoming(null);
      setChoices({});
      setMarkMissing(false);
      setErr(null);
    }
  }, [open]);

  const plan: ScenarioSyncPlan | null = useMemo(
    () => (incoming && mode === "alunos" ? planScenarioSync(incoming, students, rooms, true) : null),
    [incoming, mode, students, rooms],
  );
  const full = useMemo(
    () => (incoming && mode === "tudo" ? applyActivesoftSync(incoming, students, rooms, false, true) : null),
    [incoming, mode, students, rooms],
  );

  if (!open) return null;

  const sorted = sortRooms(rooms);
  const roomName = (id: unknown) => rooms.find((r) => sameId(r.id, id))?.name ?? "sem sala";
  const semSala = (plan?.pending ?? []).filter((p) => p.kind === "sem-sala");
  const mudou = (plan?.pending ?? []).filter((p) => p.kind === "mudou");
  const groups = [...new Set(semSala.map((p) => p.roomName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const missingList = plan?.missing ?? full?.missing ?? [];
  const missing = missingList.length;

  const choose = (ids: string[], value: string) =>
    setChoices((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, value])) }));

  /** "Mover para a turma do ActiveSoft": a sala, se existir no cenário, ou trazê-la. */
  const followValue = (p: SyncPending) => {
    const r = rooms.find((x) => (x.name || "").toLowerCase() === p.roomName.toLowerCase());
    return r ? String(r.id) : BRING_ROOM;
  };

  const fetchList = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/salas/activesoft/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ano: year }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      const list: ActivesoftStudent[] = body.students ?? [];
      if (list.length === 0) throw new Error(`O ActiveSoft ainda não tem nenhum aluno matriculado em ${year}.`);
      setIncoming(list);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!incoming) return;
    if (
      mode === "tudo" &&
      !confirm(
        "Atualizar alunos E salas?\n\nAs turmas voltam a ser as do ActiveSoft e cada aluno volta para a turma dele. " +
          "Os remanejamentos de alunos feitos neste cenário se perdem. A equipe não muda."
      )
    )
      return;
    setBusy(true);
    setErr(null);
    try {
      if (mode === "alunos" && plan) {
        const r = resolveScenarioSync(plan, rooms, choices, markMissing);
        if (r.newRooms > 0) await write("rooms", r.rooms);
        await write("students", r.students);
        alert(
          `Alunos de ${year} atualizados neste cenário:\n- Novos: ${plan.countNew}\n- Atualizados: ${plan.countUpdated}` +
            (r.newRooms > 0 ? `\n- Salas trazidas: ${r.newRooms}` : "") +
            (r.noRoom > 0 ? `\n- Ficaram sem sala (para decidir depois): ${r.noRoom}` : "") +
            (markMissing && missing > 0 ? `\n- Marcados como fora da turma: ${missing}` : "") +
            (plan.countBack > 0 ? `\n- Voltaram a constar: ${plan.countBack}` : "")
        );
      } else {
        const r = applyActivesoftSync(incoming, students, rooms, markMissing, true);
        if (r.newRoomsCount > 0) await write("rooms", r.rooms);
        await write("students", r.students);
        alert(
          `Alunos e salas de ${year} atualizados neste cenário:\n- Novos alunos: ${r.countNew}\n- Atualizados: ${r.countUpdated}\n- Salas recriadas: ${r.newRoomsCount}` +
            (markMissing && missing > 0 ? `\n- Marcados como fora da turma: ${missing}` : "")
        );
      }
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const destination = (p: SyncPending) => (
    <select
      value={choices[p.id] ?? ""}
      onChange={(e) => choose([p.id], e.target.value)}
      aria-label={`Sala de ${p.name}`}
      className={selectCls}
    >
      <option value="">Sem sala (decidir depois)</option>
      <option value={BRING_ROOM}>Trazer a sala “{p.roomName}”</option>
      {sorted.map((r) => (
        <option key={String(r.id)} value={String(r.id)}>
          {r.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Atualizar pelo ActiveSoft"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface-lowest shadow-premium-hover"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-surface-medium px-5 py-4">
          <h3 className="font-headline font-bold text-primary">Atualizar o cenário pelo ActiveSoft ({year})</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-secondary hover:text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-secondary">O que atualizar</legend>
            <label className="flex cursor-pointer gap-2.5 rounded-lg border border-surface-medium p-3">
              <input type="radio" name="modo" checked={mode === "alunos"} onChange={() => setMode("alunos")} className="mt-1" />
              <span>
                <strong className="block text-sm text-primary">Só os alunos</strong>
                <span className="text-xs text-secondary">
                  Entram os novos matriculados e saem os cancelados. Ninguém muda de sala e nenhuma sala é criada: o que
                  você remanejou fica. Aluno de uma turma que não existe no cenário aparece para você escolher a sala.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer gap-2.5 rounded-lg border border-surface-medium p-3">
              <input type="radio" name="modo" checked={mode === "tudo"} onChange={() => setMode("tudo")} className="mt-1" />
              <span>
                <strong className="block text-sm text-primary">Alunos e salas</strong>
                <span className="text-xs text-secondary">
                  As turmas voltam a ser as do ActiveSoft e cada aluno volta para a turma dele. Desfaz os remanejamentos
                  de alunos deste cenário. A equipe não muda.
                </span>
              </span>
            </label>
          </fieldset>

          {!incoming && (
            <p className="text-xs text-secondary">O Real não é alterado: a atualização vale só para este cenário.</p>
          )}

          {plan && (
            <>
              <p className="rounded-lg bg-surface-low px-3 py-2 text-sm text-primary">
                Novos alunos: <strong>{plan.countNew}</strong> · Já no cenário: <strong>{plan.countUpdated}</strong>
                {plan.countBack > 0 && (
                  <>
                    {" "}
                    · Voltaram a constar: <strong>{plan.countBack}</strong>
                  </>
                )}
                {plan.pending.length === 0 && " · Nenhuma pendência."}
              </p>

              {groups.map((g) => {
                const list = semSala.filter((p) => p.roomName === g);
                return (
                  <div key={g} className="rounded-lg border border-warning/40 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-primary">
                        A turma “{g}” não existe neste cenário ({list.length} aluno{list.length > 1 ? "s" : ""})
                      </p>
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value !== "-") choose(list.map((p) => p.id), e.target.value === "none" ? "" : e.target.value);
                        }}
                        aria-label={`Aplicar a todos da turma ${g}`}
                        className="rounded-lg border border-surface-medium bg-surface-low px-2 py-1.5 text-xs font-semibold text-primary"
                      >
                        <option value="">Aplicar a todos…</option>
                        <option value={BRING_ROOM}>Trazer a sala “{g}”</option>
                        {sorted.map((r) => (
                          <option key={String(r.id)} value={String(r.id)}>
                            Pôr todos em {r.name}
                          </option>
                        ))}
                        <option value="none">Deixar todos sem sala</option>
                      </select>
                    </div>
                    <p className="mb-2 mt-1 text-xs text-secondary">
                      Trazer a sala cria “{g}” só com os alunos que você puser nela. Quem já foi remanejado continua onde está.
                    </p>
                    <ul className="space-y-1.5">
                      {list.map((p) => (
                        <li key={p.id} className="grid grid-cols-1 items-center gap-1.5 sm:grid-cols-2">
                          <span className="text-sm text-primary">{p.name}</span>
                          {destination(p)}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}

              {mudou.length > 0 && (
                <div className="rounded-lg border border-surface-medium p-3">
                  <p className="text-sm font-bold text-primary">Trocaram de turma no ActiveSoft ({mudou.length})</p>
                  <p className="mb-2 mt-1 text-xs text-secondary">
                    O padrão é manter cada um na sala em que está neste cenário.
                  </p>
                  <ul className="space-y-1.5">
                    {mudou.map((p) => (
                      <li key={p.id} className="grid grid-cols-1 items-center gap-1.5 sm:grid-cols-2">
                        <span className="text-sm text-primary">
                          {p.name}
                          <span className="block text-xs text-secondary">no ActiveSoft agora: {p.roomName}</span>
                        </span>
                        <select
                          value={choices[p.id] ?? p.currentRoomId ?? ""}
                          onChange={(e) => choose([p.id], e.target.value)}
                          aria-label={`Sala de ${p.name}`}
                          className={selectCls}
                        >
                          <option value={p.currentRoomId ?? ""}>Manter em {roomName(p.currentRoomId)}</option>
                          <option value={followValue(p)}>Mover para {p.roomName}</option>
                        </select>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {full && (
            <p className="rounded-lg bg-surface-low px-3 py-2 text-sm text-primary">
              Novos alunos: <strong>{full.countNew}</strong> · Atualizados: <strong>{full.countUpdated}</strong> · Salas a
              recriar: <strong>{full.newRoomsCount}</strong>
            </p>
          )}

          {incoming && missing > 0 && (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-primary">
              <input type="checkbox" checked={markMissing} onChange={(e) => setMarkMissing(e.target.checked)} className="mt-1" />
              <span>
                Marcar como “fora da turma” os <strong>{missing}</strong> aluno(s) do cenário que não vieram na lista do
                ActiveSoft. Eles continuam na lista, riscados, e saem das contagens.
                <span className="mt-1 block text-xs text-secondary">
                  Não são novatos (novato vem na lista) nem formandos (aprovado continua vindo). São matrículas de {year}{" "}
                  canceladas ou apagadas no ActiveSoft, ou alunos lançados à mão aqui.
                </span>
                <span className="mt-1 block text-xs text-primary">
                  {missingList.map((m) => `${m.name} (${roomName(m.roomId)})`).join("; ")}
                </span>
              </span>
            </label>
          )}

          {err && (
            <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
              {err}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-surface-medium px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-semibold text-secondary hover:text-primary">
            Cancelar
          </button>
          {incoming ? (
            <button
              type="button"
              onClick={() => void apply()}
              disabled={busy}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? "Aplicando…" : "Aplicar no cenário"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void fetchList()}
              disabled={busy}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? "Buscando…" : "Buscar no ActiveSoft"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
