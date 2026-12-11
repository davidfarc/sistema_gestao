import { test } from "node:test";
import assert from "node:assert/strict";

import { familyStep, planSteps, stillRelevant, type PlanInput } from "./family-plan.ts";

// Regra (dez/2026): com o contrato marcado, a família só recebe mensagens da
// anamnese, mesmo que documentos e fichas não tenham passado pelo link.
const START = "2026-12-01T00:00:00.000Z";
const NOW = new Date("2026-12-11T13:00:00.000Z");

const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  id: "p1",
  createdAt: START,
  tasks: {},
  submitted: {},
  negotiationPending: false,
  appointmentId: null,
  turma: "Junior 1A",
  ...over,
});

const purposes = (p: PlanInput) => planSteps(p, START, NOW).map((m) => m.purpose);

test("contrato marcado sem fichas: só a anamnese liberada", () => {
  const p = base({
    tasks: { contrato: { s: "feito", at: "2026-12-11T12:10:00.000Z" } },
    submitted: { cadastro_matricula: "2026-12-11T12:10:00.000Z" },
  });
  assert.deepEqual(purposes(p), ["anamnese_liberada"]);
  assert.equal(familyStep(p), "anamnese_liberada");
});

test("mensagens de ficha já na fila são descartadas quando o contrato é marcado", () => {
  const p = base({ tasks: { contrato: { s: "feito", at: "2026-12-11T12:10:00.000Z" } } });
  for (const purpose of ["matricula_inicio", "ficha_cadastro", "ficha_estudante"] as const)
    assert.equal(stillRelevant(purpose, p), false, purpose);
  assert.equal(stillRelevant("anamnese_liberada", p), true);
});

test("sem contrato, o fluxo normal continua: Ficha 1 enviada pede a Ficha 2", () => {
  const p = base({
    tasks: { fichas_liberadas: { s: "feito", at: "2026-12-10T12:00:00.000Z" } },
    submitted: { cadastro_matricula: "2026-12-11T12:00:00.000Z" },
  });
  assert.deepEqual(purposes(p), ["ficha_estudante"]);
  assert.equal(stillRelevant("ficha_estudante", p), true);
});

test("anamnese agendada: nenhuma mensagem de etapa", () => {
  const p = base({
    tasks: { contrato: { s: "feito", at: "2026-12-11T12:10:00.000Z" } },
    appointmentId: "a1",
  });
  assert.deepEqual(purposes(p), []);
  assert.equal(familyStep(p), null);
});
