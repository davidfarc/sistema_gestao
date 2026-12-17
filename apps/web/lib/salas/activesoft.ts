import { DAYS, isBasicEducationRoom, sameId, todayISO } from "./logic.ts";
import type { Room, Student, Vila } from "./types.ts";

export interface ActivesoftStudent {
  id: string;
  name: string;
  roomName: string;
  birthDate: string | null;
  period?: string | null;
  status?: string | null;
  /** A = ativo, I = inativo, P = pré-matrícula, S = lista de espera. */
  statusType?: string | null;
}

export interface SyncResult {
  students: Student[];
  rooms: Room[];
  countNew: number;
  countUpdated: number;
  newRoomsCount: number;
  /** Alunos do cadastro (educação básica) que não vieram na lista do ActiveSoft. */
  missing: Student[];
  /** Quantos voltaram a constar na lista depois de terem sido marcados como fora. */
  countBack: number;
}

// Situações do ActiveSoft que significam "não está mais na turma". "Aprovado"
// e "Concluído" não entram: o aluno cumpriu o ano (igual a activesoftApi.ts).
const LEFT = new Set(["transferido", "cancelado", "desistente", "evadido", "inativo", "não efetivado", "nao efetivado"]);
export const isLeft = (src: ActivesoftStudent) => LEFT.has((src.status ?? "").trim().toLowerCase());

// Deduz Vila 1/2 pelo nome da turma — regra portada do v2.7.
export function guessVila(roomName: string): Vila {
  const n = roomName.toLowerCase();
  if (/(vila\s*2|v2)/.test(n)) return "vila2";
  return "vila1";
}

function ageFrom(birthDate: string | null): number {
  if (!birthDate) return 0;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return 0;
  return new Date().getFullYear() - d.getFullYear();
}

/** O aluno como veio do ActiveSoft, já na sala indicada. */
export function studentFromSource(src: ActivesoftStudent, roomId: string | undefined, countPreEnrolled: boolean): Student {
  return {
    id: src.id,
    name: src.name,
    age: ageFrom(src.birthDate),
    ...(roomId ? { roomId } : {}),
    schedule: { morning: [...DAYS], afternoon: [] },
    lunchDays: [],
    ...(src.period ? { period: src.period } : {}),
    ...(src.status ? { status: src.status } : {}),
    // Turma do aluno no ActiveSoft: é por ela que um cenário de planejamento
    // percebe que a secretaria trocou o aluno de turma depois do remanejamento.
    srcRoom: src.roomName,
    // A situação vem do ActiveSoft: saiu (transferido, cancelado…), ainda
    // não entrou (pré-matrícula, lista de espera) ou é aluno da turma.
    left: isLeft(src),
    pending: (src.statusType === "P" && !countPreEnrolled) || src.statusType === "S",
  };
}

/** Atualiza um aluno já cadastrado com o que veio do ActiveSoft, sem perder horário e almoço. */
export function mergeStudent(current: Student, base: Student): Student {
  const next = { ...base };
  if (next.left && !current.left) next.leftAt = todayISO();
  else if (next.left && current.leftAt) next.leftAt = current.leftAt;
  const hasSchedule =
    (current.schedule?.morning ?? []).length > 0 || (current.schedule?.afternoon ?? []).length > 0;
  const hasLunch = (current.lunchDays ?? []).length > 0;
  const merged: Student = {
    ...current,
    ...next,
    schedule: hasSchedule ? current.schedule : next.schedule,
    lunchDays: hasLunch ? current.lunchDays : next.lunchDays,
  };
  // Saída marcada à mão (evasão) vale mais que o ActiveSoft ainda "ativo".
  if (current.leftManual) {
    merged.left = true;
    merged.leftManual = true;
    merged.leftAt = current.leftAt ?? todayISO();
  }
  return merged;
}

// Aplica o resultado do ActiveSoft em cima do estado atual (rooms/students),
// preservando schedule/almoço quando o aluno já existe. Retorna próximos
// arrays completos (para escrever via write()).
export function applyActivesoftSync(
  incoming: ActivesoftStudent[],
  currentStudents: Student[],
  currentRooms: Room[],
  /** Marcar como fora da turma quem não veio na lista (o chamador confirma antes). */
  markMissing = false,
  /**
   * Pré-matrícula conta como aluno da turma? Só na previsão de um ano futuro;
   * no ano corrente, pré-matrícula não entra nas contagens.
   */
  countPreEnrolled = false
): SyncResult {
  const rooms = [...currentRooms];
  const students = [...currentStudents];
  let countNew = 0;
  let countUpdated = 0;
  let newRoomsCount = 0;
  let countBack = 0;

  for (const src of incoming) {
    if (!src.id || !src.name) continue;

    let room = rooms.find(
      (r) => (r.name || "").toLowerCase() === src.roomName.toLowerCase()
    );
    if (!room) {
      room = {
        id: String(Date.now() + Math.floor(Math.random() * 1000)),
        name: src.roomName,
        segmento: guessVila(src.roomName),
      };
      rooms.push(room);
      newRoomsCount++;
    }

    const base = studentFromSource(src, String(room.id), countPreEnrolled);

    const idx = students.findIndex((s) => sameId(s.id, src.id));
    if (idx >= 0) {
      const current = students[idx]!; // findIndex >= 0 garante o item
      if (current.left && !base.left && !current.leftManual) countBack++;
      students[idx] = mergeStudent(current, base);
      countUpdated++;
    } else {
      students.push(base);
      countNew++;
    }
  }

  // Quem está no cadastro e NÃO veio na lista: transferido, cancelado ou de
  // outro ano. Só entram as turmas da educação básica; Colônia e Oficinas têm
  // alunos que não passam pelo ActiveSoft.
  const incomingIds = new Set(incoming.map((i) => String(i.id).trim()));
  const basicRoomIds = new Set(rooms.filter(isBasicEducationRoom).map((r) => String(r.id).trim()));
  const missing = students.filter(
    (s) =>
      !incomingIds.has(String(s.id).trim()) &&
      s.left !== true &&
      (!s.roomId || basicRoomIds.has(String(s.roomId).trim()))
  );
  if (markMissing && missing.length > 0) {
    const gone = new Set(missing.map((s) => String(s.id).trim()));
    const today = todayISO();
    for (let i = 0; i < students.length; i++) {
      const s = students[i]!;
      if (gone.has(String(s.id).trim())) students[i] = { ...s, left: true, leftAt: today };
    }
  }

  return { students, rooms, countNew, countUpdated, newRoomsCount, missing, countBack };
}
