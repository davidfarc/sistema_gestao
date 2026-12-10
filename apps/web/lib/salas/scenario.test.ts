import assert from "node:assert/strict";
import { test } from "node:test";

import type { ActivesoftStudent } from "./activesoft.ts";
import { BRING_ROOM, buildScenarioState, planScenarioSync, planSummary, resolveScenarioSync } from "./scenario.ts";
import type { EscolaSimState } from "./types.ts";

const real = (): EscolaSimState => ({
  rooms: [
    { id: "1", name: "Kids 1A" },
    { id: "2", name: "Kids 1B" },
  ],
  students: [{ id: "10", name: "Aluno 2026", roomId: "1" }],
  adults: [
    { id: "a", name: "Prof A", type: "prof", assignments: [{ roomId: "1", start: "07:00", end: "12:00" }], absences: [{ date: "2026-12-01" }] },
    { id: "b", name: "Prof B", type: "prof", assignments: [{ roomId: "2", start: "07:00", end: "12:00" }] },
  ],
  staffTypes: [{ id: "prof", label: "Professor" }],
  dailyRoutine: { "2026-12-01": { notes: "x" } },
  buscaAtivaLogs: {},
  activeYear: "2026",
  yearStudents: {
    "2027": [
      { id: "20", name: "Ana", roomId: "1" },
      { id: "21", name: "Bia", roomId: "2" },
    ],
  },
});

const src = (id: string, name: string, roomName: string, status = "Cursando"): ActivesoftStudent => ({
  id,
  name,
  roomName,
  birthDate: null,
  status,
  statusType: "A",
});

test("o cenário copia salas e equipe e traz só os alunos do ano escolhido", () => {
  const s = buildScenarioState(real(), "2027");
  assert.equal(s.activeYear, "2027");
  assert.deepEqual(s.students.map((x) => x.id), ["20", "21"]);
  assert.equal(s.students[1]!.srcRoom, "Kids 1B");
  assert.equal(s.adults[0]!.absences, undefined);
  assert.deepEqual(s.dailyRoutine, {});
  assert.deepEqual(buildScenarioState(real(), "2026").students.map((x) => x.id), ["10"]);
});

test("atualizar só alunos não devolve ninguém à turma que foi juntada", () => {
  const s = buildScenarioState(real(), "2027");
  // Juntou a Kids 1B na Kids 1A.
  s.students = s.students.map((x) => ({ ...x, roomId: "1" }));
  s.rooms = s.rooms.filter((r) => r.id !== "2");

  const plan = planScenarioSync(
    [src("20", "Ana", "Kids 1A"), src("21", "Bia", "Kids 1B"), src("22", "Caio", "Kids 1A"), src("23", "Duda", "Kids 1B")],
    s.students,
    s.rooms,
  );
  // Bia continua na 1A, sem pendência: a turma dela no ActiveSoft não mudou.
  assert.equal(plan.students.find((x) => x.id === "21")!.roomId, "1");
  assert.equal(plan.students.find((x) => x.id === "22")!.roomId, "1");
  assert.deepEqual(plan.pending, [{ id: "23", name: "Duda", kind: "sem-sala", roomName: "Kids 1B" }]);
  assert.equal(plan.countNew, 2);

  // Escolhendo a sala: a Duda vai para a 1A e nenhuma sala volta.
  const a = resolveScenarioSync(plan, s.rooms, { "23": "1" }, false);
  assert.equal(a.rooms.length, 1);
  assert.equal(a.students.find((x) => x.id === "23")!.roomId, "1");

  // Trazendo a sala: só a Duda entra nela; a Bia fica onde foi posta.
  const b = resolveScenarioSync(plan, s.rooms, { "23": BRING_ROOM }, false);
  assert.equal(b.newRooms, 1);
  const nova = b.rooms.find((r) => r.name === "Kids 1B")!;
  assert.equal(b.students.find((x) => x.id === "23")!.roomId, String(nova.id));
  assert.equal(b.students.find((x) => x.id === "21")!.roomId, "1");

  // Sem escolha: fica sem sala, para decidir depois.
  const c = resolveScenarioSync(plan, s.rooms, {}, false);
  assert.equal(c.noRoom, 1);
  assert.equal(c.students.find((x) => x.id === "23")!.roomId, undefined);
});

test("troca de turma no ActiveSoft vira pendência e o padrão é manter", () => {
  const s = buildScenarioState(real(), "2027");
  const plan = planScenarioSync([src("20", "Ana", "Kids 1B"), src("21", "Bia", "Kids 1B")], s.students, s.rooms);
  assert.deepEqual(plan.pending, [{ id: "20", name: "Ana", kind: "mudou", roomName: "Kids 1B", currentRoomId: "1" }]);
  const kept = resolveScenarioSync(plan, s.rooms, {}, false);
  assert.equal(kept.students.find((x) => x.id === "20")!.roomId, "1");
  // A turma nova fica registrada: a mesma troca não volta a ser perguntada.
  assert.equal(kept.students.find((x) => x.id === "20")!.srcRoom, "Kids 1B");
  assert.equal(planScenarioSync([src("20", "Ana", "Kids 1B")], kept.students, s.rooms).pending.length, 0);
  const moved = resolveScenarioSync(plan, s.rooms, { "20": "2" }, false);
  assert.equal(moved.students.find((x) => x.id === "20")!.roomId, "2");
});

test("quem saiu é marcado e quem não veio na lista só sai se confirmar", () => {
  const s = buildScenarioState(real(), "2027");
  const plan = planScenarioSync([src("20", "Ana", "Kids 1A", "Cancelado"), src("30", "Novo fora", "Kids 1A", "Transferido")], s.students, s.rooms);
  assert.equal(plan.students.find((x) => x.id === "20")!.left, true);
  assert.equal(plan.students.some((x) => x.id === "30"), false);
  assert.deepEqual(plan.missing.map((x) => x.id), ["21"]);
  assert.equal(resolveScenarioSync(plan, s.rooms, {}, false).students.find((x) => x.id === "21")!.left, undefined);
  assert.equal(resolveScenarioSync(plan, s.rooms, {}, true).students.find((x) => x.id === "21")!.left, true);
});

test("o resumo mostra turmas e equipe a menos em relação ao Real", () => {
  const r = real();
  const s = buildScenarioState(r, "2027");
  s.students = s.students.map((x) => ({ ...x, roomId: "1" }));
  s.rooms = s.rooms.filter((x) => x.id !== "2");
  s.adults = s.adults.map((a) => (a.id === "b" ? { ...a, assignments: [] } : a));
  let sum = planSummary(s, r);
  assert.equal(sum.rooms, 1);
  assert.equal(sum.roomsReal, 2);
  assert.deepEqual(sum.roomsRemoved, ["Kids 1B"]);
  assert.deepEqual(sum.unallocated.map((a) => a.name), ["Prof B"]);
  assert.equal(sum.students, 2);

  s.adults = s.adults.filter((a) => a.id !== "b");
  sum = planSummary(s, r);
  assert.deepEqual(sum.removed.map((a) => a.name), ["Prof B"]);
  assert.deepEqual(sum.byType, [{ id: "prof", label: "Professor", count: 1, real: 2 }]);
});
