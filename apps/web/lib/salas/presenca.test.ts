import assert from "node:assert/strict";
import { test } from "node:test";

import { absenceAlerts, marksToDays, mergeDays } from "./presenca.ts";

test("marcações viram dias", () => {
  assert.deepEqual(
    marksToDays([
      { data_marcacao: "2026-12-01T00:00:00", tipo_marcacao: "E" },
      { data_marcacao: "2026-12-01T00:00:00", tipo_marcacao: "S" },
      { data_marcacao: "2026-11-30T00:00:00" },
      { data_marcacao: null },
    ]),
    ["2026-11-30", "2026-12-01"],
  );
});

test("mergeDays junta e corta 60 dias", () => {
  assert.deepEqual(mergeDays(["2026-09-01", "2026-12-01"], ["2026-12-02", "2026-12-01"], "2026-12-15"), [
    "2026-12-01",
    "2026-12-02",
  ]);
});

// Semana de 07 a 11/12/2026 (seg–sex) + 14/12 (seg). Hoje = 15/12.
const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14"];
const st = (id: string, roomKey = "A") => ({ id, name: `Aluno ${id}`, roomKey });

test("conta faltas seguidas só em dias letivos da turma", () => {
  const presence = new Map<string, string[]>([
    ["1", week],
    ["2", week],
    ["3", week.slice(0, 2)], // faltou 09, 10, 11, 14 → 4
    ["4", [...week, "2026-12-15"]], // hoje não conta como dia letivo
  ]);
  const alerts = absenceAlerts([st("1"), st("2"), st("3"), st("4")], presence, "2026-12-15");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]!.id, "3");
  assert.equal(alerts[0]!.days, 4);
  assert.equal(alerts[0]!.level, "green");
  assert.equal(alerts[0]!.lastDate, "2026-12-14");
});

test("feriado (ninguém passou) e turma sem catraca não geram falta", () => {
  const noHoliday = week.filter((d) => d !== "2026-12-08");
  const presence = new Map<string, string[]>([
    ["1", noHoliday],
    ["2", noHoliday],
    ["3", ["2026-12-07"]], // faltou 09, 10, 11, 14 (08 foi feriado) → 4
    ["9", []],
    ["10", []],
  ]);
  const alerts = absenceAlerts([st("1"), st("2"), st("3"), st("9", "B"), st("10", "B")], presence, "2026-12-15");
  assert.deepEqual(
    alerts.map((a) => [a.id, a.days]),
    [["3", 4]],
  );
});

test("níveis e aluno ainda não consultado", () => {
  const days10 = [...week, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].sort();
  const presence = new Map<string, string[]>([
    ["1", days10],
    ["2", days10],
    ["3", []],
  ]);
  const alerts = absenceAlerts([st("1"), st("2"), st("3"), st("4")], presence, "2026-12-15");
  assert.deepEqual(
    alerts.map((a) => [a.id, a.days, a.level]),
    [["3", 10, "red"]],
  );
});
