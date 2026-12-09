import { test } from "node:test";
import assert from "node:assert/strict";

import { ageVsTurma } from "./age.ts";

test("criança nova demais para a turma", () => {
  assert.equal(
    ageVsTurma("2021-05-15", "Junior 1A", "2027"),
    "Idade não confere com a turma: 5 anos em 31/03/2027 (Junior 1 pede 6)",
  );
});

test("idade certa não avisa", () => {
  assert.equal(ageVsTurma("2021-02-10", "Junior 1A", "2027"), null);
  assert.equal(ageVsTurma("2021-03-31", "Junior 1A", "2027"), null);
  assert.equal(ageVsTurma("10/02/2021", "Junior 1 B", "2027"), null);
});

test("aniversário em 01/04 fica para o ano seguinte", () => {
  assert.match(ageVsTurma("2021-04-01", "Junior 1A", "2027") ?? "", /5 anos/);
});

test("criança mais velha que a turma", () => {
  assert.match(
    ageVsTurma("2019-01-10", "Junior 2B", "2027") ?? "",
    /8 anos.*pede 7/,
  );
});

test("sem dados ou Educação Infantil não avisa", () => {
  assert.equal(ageVsTurma("", "Junior 1A", "2027"), null);
  assert.equal(ageVsTurma("2021-05-15", "Junior 1A", ""), null);
  assert.equal(ageVsTurma("2022-05-15", "Kids 3", "2027"), null);
  assert.equal(ageVsTurma("2022-05-15", "Little Kids A", "2027"), null);
});
