import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { diferencas, sugerir } from "./decisoes.ts";
import { EMPTY_NEGOTIATION, normalizePrime, primeText, type NegotiationData } from "./negotiation.ts";
import { parsePlanoPagamento } from "./planos.ts";

const catalogo = parsePlanoPagamento(
  readFileSync(new URL("./__fixtures__/planos-2027.planopagamento", import.meta.url), "latin1"),
)!.planos;

const neg = (p: Partial<NegotiationData>): NegotiationData => ({
  ...EMPTY_NEGOTIATION,
  ano: "2027",
  turma: "Junior 6",
  prime_dias: ["Quinta"],
  valor_12x: 3000,
  ...p,
});

const base = (p: Partial<NegotiationData> = {}, turmaFicha1 = "") =>
  sugerir({
    turmaFicha1,
    turmaCard: "Junior 6",
    negociacao: neg(p),
    negociacaoVersao: 1,
    catalogo,
    ano: "2027",
  });

test("normalizePrime: dias da turma, Prime N, aluno especial e 12x/13x", () => {
  const n = normalizePrime(neg({ prime_dias: ["Segunda"], valor_12x: 3000, valor_13x: 2800, opcao_parcelas: "13x" }));
  assert.deepEqual(n.prime_dias, ["Segunda", "Quinta"]);
  assert.equal(n.prime, "Prime 2");
  assert.equal(n.opcao_parcelas, "13x");
  assert.equal(primeText(n), "Prime 2 (segunda e quinta)");
  const e = normalizePrime(neg({ turma: "Junior 3A", aluno_especial: true, prime_dias: ["Terça"] }));
  assert.deepEqual(e.prime_dias, []);
  assert.equal(primeText(e), "Sem Prime (aluno especial)");
  // No Médio não existe aluno especial.
  assert.equal(normalizePrime(neg({ turma: "Junior 11", aluno_especial: true })).aluno_especial, false);
  // Só um valor: a opção é esse valor; os dois sem escolha: vazio.
  assert.equal(normalizePrime(neg({ valor_12x: null, valor_13x: 2800 })).opcao_parcelas, "13x");
  assert.equal(normalizePrime(neg({ valor_13x: 2800 })).opcao_parcelas, "");
  // Negociação antiga sem os dias: fica como estava.
  assert.equal(normalizePrime(neg({ prime_dias: null, prime: "Prime 2" })).prime, "Prime 2");
});

test("sugestão: plano, contrato e turma da Ficha 1", () => {
  const s = base({ desconto_mensalidade: 20 }, "Junior 6");
  assert.equal(s.plano, "Ens. Fundamental I e II - Prime 1 - 2027");
  assert.equal(s.contratoEspecial, false);
  assert.equal(s.turmaOrigem, "ficha1");
  const m = base({ turma: "Junior 11", prime_dias: [], valor_12x: null, valor_13x: 3000, desconto_mensalidade: 60 }, "Junior 11");
  assert.equal(m.plano, "Ens. Médio - Prime 2 - 2027 c/ Rematr Antecipada");
  assert.equal(m.contratoEspecial, true);
  assert.equal(base({ valor_13x: 2800 }).planoMotivo, "falta escolher 12x ou 13x na negociação");
});

test("diferenças depois da confirmação", () => {
  const conf = { ...base(), turma: "Junior 6" };
  assert.deepEqual(diferencas(conf, base()), []);
  assert.deepEqual(diferencas(conf, base({ prime_dias: ["Quinta", "Sexta"] })), ["Prime mudou de 1 para 2"]);
  assert.deepEqual(diferencas(conf, { ...base(), negociacaoVersao: 2 }), ["Nova versão da negociação (2)"]);
  assert.deepEqual(diferencas(conf, base({ desconto_mensalidade: 40 })), [
    "Contrato mudou: agora Só o contrato de descontos especiais (desconto de 40%, acima de 30%)",
  ]);
});
