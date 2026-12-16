// Cenários de planejamento da Gestão de Vila: lógica pura (sem banco, sem tela).
//
// Um cenário é uma cópia do estado da Vila para um ano letivo. Nele a gestão
// junta turmas e mexe na equipe sem tocar no Real. A atualização pelo ActiveSoft
// respeita o que foi remanejado: quem já tem sala fica onde está, e o que não
// dá para decidir sozinho vira PENDÊNCIA para a pessoa resolver aluno por aluno.

import { guessVila, mergeStudent, studentFromSource, type ActivesoftStudent } from "./activesoft.ts";
import { isActiveStudent, isBasicEducationRoom, panelRooms, sameId, todayISO, translateType } from "./logic.ts";
import type { Adult, EscolaSimState, Room, StaffType, Student } from "./types.ts";

const sid = (v: unknown) => String(v ?? "").trim();
const low = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Quantos cenários cabem por organização (cada um é uma cópia inteira da Vila). */
export const MAX_SCENARIOS = 8;

export interface ScenarioMeta {
  id: string;
  name: string;
  year: string;
  updatedAt: string;
}

/**
 * Estado inicial de um cenário, copiado do Real: salas e equipe como estão hoje
 * e os alunos do ano letivo escolhido. Faltas do dia e rotina não vão junto:
 * planejamento não tem "hoje".
 */
export function buildScenarioState(real: EscolaSimState, year: string): EscolaSimState {
  const current = real.activeYear ?? "";
  const source = year === current ? real.students : (real.yearStudents?.[year] ?? []);
  const roomName = new Map(real.rooms.map((r) => [sid(r.id), r.name]));
  return {
    rooms: real.rooms.map((r) => ({ ...r })),
    adults: real.adults.map((a) => {
      const copy: Adult = { ...a, assignments: (a.assignments ?? []).map((x) => ({ ...x })) };
      delete copy.absences;
      delete copy.leaveHistory;
      return copy;
    }),
    staffTypes: real.staffTypes.map((t) => ({ ...t })),
    students: source.map((s) => ({ ...s, srcRoom: s.srcRoom ?? roomName.get(sid(s.roomId)) })),
    dailyRoutine: {},
    buscaAtivaLogs: {},
    activeYear: year,
    yearStudents: {},
  };
}

// ── Atualização pelo ActiveSoft, modo "só alunos" ───────────────────────────

/** Escolha especial: criar no cenário a sala com o nome da turma do ActiveSoft. */
export const BRING_ROOM = "__trazer__";

export interface SyncPending {
  id: string;
  name: string;
  /**
   * "sem-sala": a turma do aluno no ActiveSoft não existe neste cenário.
   * "mudou": o aluno já estava alocado e a secretaria trocou a turma dele.
   */
  kind: "sem-sala" | "mudou";
  /** Turma no ActiveSoft agora. */
  roomName: string;
  /** Sala em que está no cenário (só em "mudou"). */
  currentRoomId?: string;
}

export interface ScenarioSyncPlan {
  /** Lista completa já atualizada. Pendentes "sem-sala" novos entram sem sala. */
  students: Student[];
  pending: SyncPending[];
  /** Estão no cenário e não vieram na lista do ActiveSoft. */
  missing: Student[];
  countNew: number;
  countUpdated: number;
  countBack: number;
}

/**
 * Calcula a atualização "só alunos": entram os novos, os dados de quem já
 * existe são atualizados e NINGUÉM muda de sala. Nenhuma sala é criada aqui.
 */
export function planScenarioSync(
  incoming: ActivesoftStudent[],
  currentStudents: Student[],
  rooms: Room[],
  countPreEnrolled = true,
): ScenarioSyncPlan {
  const students = [...currentStudents];
  const pending: SyncPending[] = [];
  const roomByName = new Map(rooms.map((r) => [low(r.name), r]));
  const roomById = new Map(rooms.map((r) => [sid(r.id), r]));
  let countNew = 0;
  let countUpdated = 0;
  let countBack = 0;

  for (const src of incoming) {
    if (!src.id || !src.name) continue;
    const sameName = roomByName.get(low(src.roomName));
    const idx = students.findIndex((s) => sameId(s.id, src.id));

    if (idx < 0) {
      const base = studentFromSource(src, sameName ? String(sameName.id) : undefined, countPreEnrolled);
      // Quem já saiu e nunca esteve no cenário não interessa ao planejamento.
      if (base.left) continue;
      students.push(base);
      countNew++;
      if (!sameName) pending.push({ id: sid(src.id), name: src.name, kind: "sem-sala", roomName: src.roomName });
      continue;
    }

    const current = students[idx]!;
    const base = studentFromSource(src, undefined, countPreEnrolled);
    if (current.left && !base.left && !current.leftManual) countBack++;
    // A sala é a do cenário: o remanejamento manda.
    const merged: Student = { ...mergeStudent(current, base), roomId: current.roomId };
    if (current.roomId === undefined) delete merged.roomId;
    students[idx] = merged;
    countUpdated++;
    if (merged.left) continue;

    const room = roomById.get(sid(current.roomId));
    if (!room) {
      // Ficou sem sala numa atualização anterior (ou a sala sumiu).
      if (sameName) students[idx] = { ...merged, roomId: String(sameName.id) };
      else pending.push({ id: sid(src.id), name: src.name, kind: "sem-sala", roomName: src.roomName });
    } else if (current.srcRoom && low(current.srcRoom) !== low(src.roomName) && low(room.name) !== low(src.roomName)) {
      pending.push({
        id: sid(src.id),
        name: src.name,
        kind: "mudou",
        roomName: src.roomName,
        currentRoomId: sid(room.id),
      });
    }
  }

  const incomingIds = new Set(incoming.map((i) => sid(i.id)));
  const basicRoomIds = new Set(rooms.filter(isBasicEducationRoom).map((r) => sid(r.id)));
  const missing = students.filter(
    (s) => !incomingIds.has(sid(s.id)) && s.left !== true && (!s.roomId || basicRoomIds.has(sid(s.roomId))),
  );

  return { students, pending, missing, countNew, countUpdated, countBack };
}

/**
 * Aplica as escolhas das pendências. `choices[idDoAluno]` é o id de uma sala,
 * `BRING_ROOM` (cria a sala com o nome da turma do ActiveSoft e põe só esse
 * aluno nela; quem já estava alocado continua onde está) ou "" (fica sem sala,
 * para decidir depois).
 */
export function resolveScenarioSync(
  plan: ScenarioSyncPlan,
  rooms: Room[],
  choices: Record<string, string>,
  markMissing: boolean,
): { students: Student[]; rooms: Room[]; newRooms: number; noRoom: number } {
  const nextRooms = [...rooms];
  const students = [...plan.students];
  let newRooms = 0;
  let noRoom = 0;
  let seq = 0;

  for (const p of plan.pending) {
    const idx = students.findIndex((s) => sameId(s.id, p.id));
    if (idx < 0) continue;
    const choice = choices[p.id] ?? (p.kind === "mudou" ? (p.currentRoomId ?? "") : "");
    let roomId = choice;
    if (choice === BRING_ROOM) {
      let room = nextRooms.find((r) => low(r.name) === low(p.roomName));
      if (!room) {
        room = { id: String(Date.now() + seq++), name: p.roomName, segmento: guessVila(p.roomName) };
        nextRooms.push(room);
        newRooms++;
      }
      roomId = String(room.id);
    }
    const s = { ...students[idx]! };
    if (roomId) s.roomId = roomId;
    else {
      delete s.roomId;
      noRoom++;
    }
    students[idx] = s;
  }

  if (markMissing && plan.missing.length > 0) {
    const gone = new Set(plan.missing.map((s) => sid(s.id)));
    const today = todayISO();
    for (let i = 0; i < students.length; i++) {
      const s = students[i]!;
      if (gone.has(sid(s.id))) students[i] = { ...s, left: true, leftAt: today };
    }
  }
  return { students, rooms: nextRooms, newRooms, noRoom };
}

// ── Resumo do planejamento (cenário × Real) ─────────────────────────────────

export interface PlanSummary {
  rooms: number;
  roomsReal: number;
  /** Salas do Real que não existem no cenário, e as criadas só no cenário. */
  roomsRemoved: string[];
  roomsAdded: string[];
  students: number;
  studentsNoRoom: number;
  staff: number;
  staffReal: number;
  byType: { id: string; label: string; count: number; real: number }[];
  /** Estão no cenário sem nenhuma sala. */
  unallocated: Adult[];
  /** Estão no Real e saíram do quadro no cenário. */
  removed: Adult[];
  /** Vagas novas: existem só no cenário. */
  added: Adult[];
}

/** Tem ao menos uma alocação numa sala que existe? */
function hasRoom(a: Adult, roomIds: Set<string>): boolean {
  return (a.assignments ?? []).some((x) => roomIds.has(sid(x.roomId)));
}

export function planSummary(plan: EscolaSimState, real: EscolaSimState): PlanSummary {
  const planRooms = panelRooms(plan.rooms);
  const realRooms = panelRooms(real.rooms);
  const planNames = new Set(planRooms.map((r) => low(r.name)));
  const realNames = new Set(realRooms.map((r) => low(r.name)));
  const roomIds = new Set(plan.rooms.map((r) => sid(r.id)));
  const active = plan.students.filter(isActiveStudent);
  const planIds = new Set(plan.adults.map((a) => sid(a.id)));
  const realIds = new Set(real.adults.map((a) => sid(a.id)));

  const types: StaffType[] = [...plan.staffTypes];
  const typeIds = new Set<string>([...plan.adults, ...real.adults].map((a) => a.type ?? ""));
  const byType = [...typeIds]
    .map((id) => ({
      id,
      label: id ? translateType(types, id) : "Sem função",
      count: plan.adults.filter((a) => (a.type ?? "") === id).length,
      real: real.adults.filter((a) => (a.type ?? "") === id).length,
    }))
    .sort((a, b) => b.real - a.real || a.label.localeCompare(b.label));

  return {
    rooms: planRooms.length,
    roomsReal: realRooms.length,
    roomsRemoved: realRooms.filter((r) => !planNames.has(low(r.name))).map((r) => r.name),
    roomsAdded: planRooms.filter((r) => !realNames.has(low(r.name))).map((r) => r.name),
    students: active.length,
    studentsNoRoom: active.filter((s) => !roomIds.has(sid(s.roomId))).length,
    staff: plan.adults.length,
    staffReal: real.adults.length,
    byType,
    unallocated: plan.adults.filter((a) => !hasRoom(a, roomIds)),
    removed: real.adults.filter((a) => !planIds.has(sid(a.id))),
    added: plan.adults.filter((a) => !realIds.has(sid(a.id))),
  };
}
