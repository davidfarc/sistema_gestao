import assert from "node:assert/strict";
import { test } from "node:test";

import { progressOf, weekdaysInclusive } from "./busca.ts";

// 2026-12-14 é segunda-feira.
test("dias úteis contam seg–sex", () => {
  assert.equal(weekdaysInclusive("2026-12-14", "2026-12-18"), 5);
  assert.equal(weekdaysInclusive("2026-12-18", "2026-12-21"), 2); // sex e seg
  assert.equal(weekdaysInclusive("2026-12-19", "2026-12-20"), 0); // fim de semana
  assert.equal(weekdaysInclusive("2026-12-15", "2026-12-14"), 0);
});

test("tentativa sem sucesso não conta", () => {
  const p = progressOf(
    "2026-12-14",
    [
      { date: "2026-12-14", reached: false },
      { date: "2026-12-14", reached: true },
    ],
    "2026-12-15",
  );
  assert.equal(p.done, 1);
  assert.equal(p.failed, 1);
  assert.equal(p.day, 2);
  assert.equal(p.behind, 0);
});

test("dias úteis sem contato desde o início ou o último contato", () => {
  // Começou na segunda, ninguém conseguiu falar; hoje é quinta: seg, ter e qua passaram.
  assert.equal(progressOf("2026-12-14", [], "2026-12-17").behind, 3);
  // No próprio dia do início, ainda não está atrasada.
  assert.equal(progressOf("2026-12-14", [], "2026-12-14").behind, 0);
  // Último contato na sexta; hoje é segunda: o fim de semana não conta.
  assert.equal(progressOf("2026-12-14", [{ date: "2026-12-18", reached: true }], "2026-12-21").behind, 0);
  // Último contato na sexta; hoje é terça: a segunda passou sem contato.
  assert.equal(progressOf("2026-12-14", [{ date: "2026-12-18", reached: true }], "2026-12-22").behind, 1);
});

test("completa no 5º contato que conta", () => {
  const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const p = progressOf("2026-12-14", days.map((date) => ({ date, reached: true })), "2026-12-28");
  assert.equal(p.done, 5);
  assert.equal(p.complete, true);
  assert.equal(p.behind, 0);
});
