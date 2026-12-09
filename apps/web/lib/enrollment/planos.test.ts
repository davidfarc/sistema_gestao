import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { classificar, parsePlanoPagamento, resolverPlano } from "./planos.ts";
import { planSegment, primeDays, primeFixedDays } from "./prime.ts";

const arquivo = readFileSync(
  new URL("./__fixtures__/planos-2027.planopagamento", import.meta.url),
  "latin1",
);
const imp = parsePlanoPagamento(arquivo)!;

test("arquivo de 2027: 47 planos classificados", () => {
  assert.equal(imp.ano, "2027");
  assert.deepEqual(
    { ...imp.resumo, avisos: undefined },
    { total: 47, anual: 26, rematricula: 13, oficina: 7, outro: 1, avisos: undefined },
  );
  const fund2 = imp.planos.find((p) => p.nome === "Ens. Fundamental I e II - Prime 2 - 2027")!;
  assert.equal(fund2.parcelas, 12);
  assert.equal(fund2.total, 47088);
  assert.equal(fund2.valor_parcela, 3924);
  assert.ok(imp.planos.every((p) => p.ativo));
});

test("avisos: ano errado no nome e vencimentos fora do ano", () => {
  const a = imp.resumo.avisos.join("\n");
  assert.match(a, /Prime 3 - 207 c\/ Rematr Antec": o nome não traz o ano 2027/);
  assert.match(a, /Prime 0 - 2027 \(Alunos Esp\)": 12 parcela\(s\) com vencimento fora de 2027/);
});

test("classificação tolera as variações dos nomes", () => {
  assert.deepEqual(classificar("Ens. Fundamental I e II - Prime 3 - 207 c/ Rematr Antec"), {
    tipo: "anual", segmento: "fundamental", prime: 3, antecipada: true, especial: false,
  });
  assert.deepEqual(classificar("Ens. Médio - Prime 2 - 2027 c/ Rematr Antecipada"), {
    tipo: "anual", segmento: "medio", prime: 2, antecipada: true, especial: false,
  });
  assert.deepEqual(classificar("Rematr. Ens. Medio  - PR 2"), {
    tipo: "rematricula", segmento: "medio", prime: 2, antecipada: false, especial: false,
  });
  assert.equal(classificar("Rematr. Prime 5- Infantil").prime, 5);
  assert.equal(classificar("Ens. Fundamental I e II - Prime 0 - 2027 (Alunos Esp)").especial, true);
  assert.equal(classificar("Oficina Ballet").tipo, "oficina");
  assert.equal(classificar("Sem Cobrança").tipo, "outro");
});

test("arquivo que não é do ActiveSoft", () => {
  assert.equal(parsePlanoPagamento("nome;valor\nA;1"), null);
});

const pedir = (turma: string, dias: string[], opcao: "12x" | "13x" | "", especial = false) =>
  resolverPlano(
    imp.planos,
    { segmento: planSegment(turma), primeN: primeDays(turma, dias, especial).length, opcao, especial },
    "2027",
  );

test("resolverPlano: as combinações da escola", () => {
  assert.deepEqual(pedir("Junior 6", ["Segunda"], "12x"), {
    nome: "Ens. Fundamental I e II - Prime 2 - 2027",
  });
  assert.deepEqual(pedir("Junior 6", [], "13x"), {
    nome: "Ens. Fundamental I e II - Prime 1 - 2027 c/ Rematr Antec",
  });
  assert.deepEqual(pedir("Little Kids B", [], "13x"), {
    nome: "Infantil - Prime 0 - 2027 c/ Rematr Antec",
  });
  assert.deepEqual(pedir("Junior 11", [], "13x"), {
    nome: "Ens. Médio - Prime 2 - 2027 c/ Rematr Antecipada",
  });
  assert.deepEqual(pedir("Junior 3A", [], "12x", true), {
    nome: "Ens. Fundamental I e II - Prime 0 - 2027 (Alunos Esp)",
  });
  assert.deepEqual(pedir("Junior 10", ["Sexta"], "12x"), {
    motivo: "no Médio só existe Prime 2 em 2027",
  });
  assert.deepEqual(pedir("Junior 6", [], ""), { motivo: "falta escolher 12x ou 13x na negociação" });
  assert.match(
    (resolverPlano([], { segmento: "medio", primeN: 2, opcao: "12x", especial: false }, "2028") as { motivo: string }).motivo,
    /importe os planos de 2028/,
  );
});

test("dias de Prime: obrigatórios da turma + extras", () => {
  assert.deepEqual(primeFixedDays("Junior 6"), ["Quinta"]);
  assert.deepEqual(primeDays("Junior 6", ["Segunda", "Quinta"]), ["Segunda", "Quinta"]);
  assert.deepEqual(primeDays("Junior 10", []), ["Segunda", "Quarta"]);
  assert.deepEqual(primeDays("Kids 2A", ["Sexta"]), ["Sexta"]);
  assert.deepEqual(primeDays("Junior 3A", ["Segunda"], true), []);
  assert.deepEqual(primeDays("Junior 10", [], true), ["Segunda", "Quarta"]);
});
