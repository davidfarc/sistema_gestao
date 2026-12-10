"use client";

import { useMemo, useState } from "react";
import { RefreshCw, AlertCircle, Search, Plus, Pencil, Trash2, Upload, RefreshCcw } from "lucide-react";
import { useSalasControls, useSalasData } from "@/lib/salas/SalasContext";
import { sameId } from "@/lib/salas/logic";
import { useSalasWrite } from "@/lib/salas/SalasContext";
import StudentFormModal from "@/components/salas/StudentFormModal";
import { ImportStudentsModal } from "@/components/salas/ImportModal";
import ScenarioSyncModal from "@/components/salas/ScenarioSyncModal";
import { applyActivesoftSync, type ActivesoftStudent } from "@/lib/salas/activesoft";
import type { Room, Student, Vila } from "@/lib/salas/types";

function studentVila(room: Room | undefined): Vila {
  return room?.segmento === "vila2" ? "vila2" : "vila1";
}

function periodo(s: Student): string {
  const m = (s.schedule?.morning ?? []).length > 0 ? "M" : "";
  const t = (s.schedule?.afternoon ?? []).length > 0 ? "T" : "";
  return m + t || "-";
}

export default function AlunosPage() {
  const { data, loading, error, scenarioMeta } = useSalasData();
  const { year, currentYear, years, setYear } = useSalasControls();
  const [scenarioSync, setScenarioSync] = useState(false);
  const [noRoomOnly, setNoRoomOnly] = useState(false);
  const write = useSalasWrite();
  const [name, setName] = useState("");
  const [vila, setVila] = useState<"" | Vila>("");
  const [turma, setTurma] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const rooms = data?.rooms ?? [];
  const roomOf = useMemo(() => {
    const map = new Map<string, Room>();
    for (const r of rooms) map.set(String(r.id).trim(), r);
    return (roomId: Student["roomId"]) => map.get(String(roomId ?? "").trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms]);

  const filtered = useMemo(() => {
    const students = data?.students ?? [];
    return students.filter((s) => {
      const room = roomOf(s.roomId);
      const matchName =
        !name ||
        s.name.toLowerCase().includes(name.toLowerCase()) ||
        String(s.id).includes(name);
      const matchTurma = !turma || (!!room && (room.name || "").toLowerCase().includes(turma.toLowerCase()));
      const matchVila = !vila || studentVila(room) === vila;
      const matchNoRoom = !noRoomOnly || (!room && !s.left);
      return matchName && matchTurma && matchVila && matchNoRoom;
    });
  }, [data?.students, name, turma, vila, roomOf, noRoomOnly]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 text-secondary py-24">
        <RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" />
        <span>Carregando alunos…</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto mt-24 bg-danger/5 border border-danger/20 rounded-2xl p-6 text-center">
        <AlertCircle className="w-6 h-6 text-danger mx-auto mb-2" aria-hidden="true" />
        <p className="text-danger font-semibold">Não foi possível carregar os alunos</p>
        <p className="text-secondary text-sm mt-1">{error ?? "Sem resposta do banco."}</p>
      </div>
    );
  }

  const students = data.students;
  // Sem sala: alunos ativos que não estão em nenhuma sala existente (pendência do planejamento).
  const noRoom = students.filter((s) => !s.left && !roomOf(s.roomId)).length;
  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (s: Student) => {
    setEditing(s);
    setModalOpen(true);
  };
  const handleDelete = async (s: Student) => {
    if (!confirm(`Excluir o aluno "${s.name}"?`)) return;
    await write(
      "students",
      students.filter((x) => !sameId(x.id, s.id))
    );
  };

  const syncActivesoft = async () => {
    // Num cenário de planejamento a atualização pergunta o que atualizar e não
    // desfaz os remanejamentos.
    if (scenarioMeta) {
      setScenarioSync(true);
      return;
    }
    if (!confirm(`Buscar no ActiveSoft os alunos de ${year} e atualizar o cadastro?`)) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/salas/activesoft/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Sincroniza o ano letivo que está em exibição.
        body: JSON.stringify(year === currentYear ? {} : { ano: year }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      const incoming: ActivesoftStudent[] = body.students ?? [];
      // Guarda qual é o ano corrente segundo o ActiveSoft (define o padrão do seletor).
      if (typeof body.currentYear === "string" && body.currentYear !== data?.activeYear) {
        await write("activeYear", body.currentYear);
      }
      if (incoming.length === 0) {
        alert(
          year === currentYear
            ? "ActiveSoft respondeu, mas não veio nenhum aluno."
            : `O ActiveSoft ainda não tem nenhum aluno matriculado em ${year} (${body.rooms ?? 0} turmas criadas, sem matrículas lançadas).`
        );
        return;
      }
      // Ano futuro é previsão: a pré-matrícula conta na turma. O ano corrente não muda.
      const forecast = year !== currentYear;
      let result = applyActivesoftSync(incoming, students, rooms, false, forecast);
      // Quem está no cadastro e não veio na lista: pergunta antes de marcar.
      const missing = result.missing.length;
      const mark =
        missing > 0 &&
        confirm(
          `${missing} aluno(s) do cadastro não estão na lista atual do ActiveSoft ` +
            `(transferidos, cancelados ou de outro ano letivo).\n\n` +
            result.missing
              .slice(0, 20)
              .map((m) => `- ${m.name} (${roomOf(m.roomId)?.name ?? "sem sala"})`)
              .join("\n") +
            (missing > 20 ? `\n… e mais ${missing - 20}` : "") +
            `\n\nMarcar como "fora da turma"? Eles continuam na lista, riscados, e saem de todas as contagens. ` +
            `Dá para desfazer editando o aluno.`
        );
      if (mark) result = applyActivesoftSync(incoming, students, rooms, true, forecast);
      if (result.newRoomsCount > 0) await write("rooms", result.rooms);
      await write("students", result.students);
      alert(
        `Sincronização de ${year} OK:\n- Novos alunos: ${result.countNew}\n- Atualizados: ${result.countUpdated}\n- Novas salas: ${result.newRoomsCount}` +
          (mark ? `\n- Marcados como fora da turma: ${missing}` : missing > 0 ? `\n- Fora da lista do ActiveSoft (não marcados): ${missing}` : "") +
          (result.countBack > 0 ? `\n- Voltaram a constar: ${result.countBack}` : "") +
          (body.guardians?.error
            ? `\n\nResponsáveis: não atualizados (${body.guardians.error})`
            : body.guardians
              ? `\n\nResponsáveis atualizados: ${body.guardians.guardians}` +
                (body.guardians.studentsWithoutPhone > 0
                  ? ` (${body.guardians.studentsWithoutPhone} aluno(s) sem nenhum celular de responsável no ActiveSoft)`
                  : "")
              : "")
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Erro na sincronização: ${msg}`);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[240px]">
          <label className="block text-xs font-bold text-secondary uppercase tracking-wide mb-1.5">
            Buscar aluno (nome ou ID)
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-secondary" aria-hidden="true" />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Maria Eduarda…"
              className="w-full bg-surface-lowest border border-surface-medium text-primary rounded-lg pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="w-40">
          <label className="block text-xs font-bold text-secondary uppercase tracking-wide mb-1.5">Vila</label>
          <select
            value={vila}
            onChange={(e) => setVila(e.target.value as "" | Vila)}
            className="w-full bg-surface-lowest border border-surface-medium text-primary rounded-lg px-3 py-2 text-sm"
          >
            <option value="">Todas</option>
            <option value="vila1">Vila 1</option>
            <option value="vila2">Vila 2</option>
          </select>
        </div>
        <div className="w-48">
          <label className="block text-xs font-bold text-secondary uppercase tracking-wide mb-1.5">Turma</label>
          <input
            value={turma}
            onChange={(e) => setTurma(e.target.value)}
            placeholder="Ex: Kids 1…"
            className="w-full bg-surface-lowest border border-surface-medium text-primary rounded-lg px-3 py-2 text-sm"
          />
        </div>
        <div className="bg-surface-medium text-secondary px-4 py-2 rounded-lg text-sm font-bold">
          Encontrados: {filtered.length} · Ativos: {filtered.filter((x) => !x.left && !x.pending).length}
        </div>
        {((scenarioMeta && noRoom > 0) || noRoomOnly) && (
          <button
            type="button"
            onClick={() => setNoRoomOnly((v) => !v)}
            aria-pressed={noRoomOnly}
            title="Mostrar só os alunos que ainda não estão em nenhuma sala"
            className={
              noRoomOnly
                ? "bg-danger text-white px-3.5 py-2 rounded-lg text-sm font-bold"
                : "bg-danger/10 text-danger border border-danger/30 px-3.5 py-2 rounded-lg text-sm font-bold"
            }
          >
            Sem sala: {noRoom}
          </button>
        )}
        {scenarioMeta ? (
          <span className="bg-warning/15 text-warning px-3 py-2 rounded-lg text-sm font-bold">
            Cenário {scenarioMeta.year}: {scenarioMeta.name}
          </span>
        ) : (
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            aria-label="Ano letivo"
            title="Ano letivo"
            className="bg-surface-lowest border border-surface-medium text-primary rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y === currentYear ? y : `${y} (previsão)`}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={syncActivesoft}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 bg-surface-lowest border border-surface-medium text-secondary hover:text-primary px-3.5 py-2 rounded-lg text-sm font-semibold disabled:opacity-60"
          title="Sincronizar alunos com ActiveSoft (server-side)"
        >
          <RefreshCcw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
          {syncing ? "Sincronizando…" : "ActiveSoft"}
        </button>
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          className="inline-flex items-center gap-1.5 bg-surface-lowest border border-surface-medium text-secondary hover:text-primary px-3.5 py-2 rounded-lg text-sm font-semibold"
        >
          <Upload className="w-4 h-4" aria-hidden="true" /> Importar
        </button>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 bg-primary text-white px-3.5 py-2 rounded-lg text-sm font-bold hover:bg-primary-high transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Novo Aluno
        </button>
      </div>

      <div className="bg-surface-lowest border border-black/5 rounded-2xl overflow-hidden shadow-premium-soft">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface-low text-secondary text-xs uppercase tracking-wide">
                <th className="text-left font-semibold px-4 py-3">ID</th>
                <th className="text-left font-semibold px-4 py-3">Nome</th>
                <th className="text-left font-semibold px-4 py-3">Idade</th>
                <th className="text-left font-semibold px-4 py-3">Sala</th>
                <th className="text-left font-semibold px-4 py-3">Período</th>
                <th className="text-left font-semibold px-4 py-3">Almoço</th>
                <th className="text-right font-semibold px-4 py-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const room = roomOf(s.roomId);
                const sala = sameId(s.roomId, 0) ? "Pátio" : room ? room.name : s.left ? "N/A" : "Sem sala";
                return (
                  <tr key={String(s.id)} className="border-t border-surface-medium hover:bg-surface-low/60">
                    <td className="px-4 py-3">
                      <span className="bg-surface-medium text-secondary text-[11px] px-2 py-0.5 rounded-md">{String(s.id)}</span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-primary">
                      <span className={s.left ? "line-through opacity-60" : undefined}>{s.name}</span>
                      {s.left && (
                        <span className="ml-2 rounded-md bg-danger/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-danger">
                          {s.status && s.status !== "Cursando" ? s.status : "Fora da turma"}
                        </span>
                      )}
                      {!s.left && (s.pending || s.status === "Pré-matrícula") && (
                        <span className="ml-2 rounded-md bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning">
                          {s.status || "Pré-matrícula"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-secondary">{s.age || 0} anos</td>
                    <td className="px-4 py-3 text-secondary">{sala}</td>
                    <td className="px-4 py-3 text-secondary">{periodo(s)}</td>
                    <td className="px-4 py-3 text-secondary">{(s.lunchDays ?? []).length > 0 ? "✓" : "-"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          title="Editar"
                          className="text-secondary hover:text-primary inline-flex items-center gap-1 text-xs font-semibold"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          title="Excluir"
                          className="text-secondary/70 hover:text-danger inline-flex items-center gap-1 text-xs font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-secondary italic">
                    Nenhum aluno encontrado com estes filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <StudentFormModal
        open={modalOpen}
        student={editing}
        students={students}
        rooms={rooms}
        onClose={() => setModalOpen(false)}
      />

      <ScenarioSyncModal
        open={scenarioSync}
        year={scenarioMeta?.year ?? year}
        students={students}
        rooms={rooms}
        onClose={() => setScenarioSync(false)}
      />

      <ImportStudentsModal
        open={importOpen}
        students={students}
        rooms={rooms}
        onClose={() => setImportOpen(false)}
      />
    </div>
  );
}
