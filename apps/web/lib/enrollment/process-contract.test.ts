import assert from "node:assert/strict";
import { test } from "node:test";

import {
  contractCleared,
  contractClearedAt,
  STAGES,
  stageDone,
  type TaskMap,
} from "./process.ts";

const contrato = STAGES.find((s) => s.id === "contrato")!;

test("só o contrato enviado não libera nem avança", () => {
  const t: TaskMap = { contrato: { s: "feito", at: "2026-12-10T10:00:00Z" } };
  assert.equal(contractCleared(t), false);
  assert.equal(stageDone(contrato, t, {}), false);
});

test("contrato enviado + assinado + 1ª mensalidade paga: libera e avança", () => {
  const t: TaskMap = {
    contrato: { s: "feito", at: "2026-12-10T10:00:00Z" },
    contrato_assinado: { s: "feito", at: "2026-12-12T10:00:00Z" },
    pagamento: { s: "feito", at: "2026-12-11T10:00:00Z" },
  };
  assert.equal(contractCleared(t), true);
  assert.equal(contractClearedAt(t), "2026-12-12T10:00:00Z");
  assert.equal(stageDone(contrato, t, {}), true);
});

test("falta o pagamento: segura", () => {
  const t: TaskMap = {
    contrato: { s: "feito" },
    contrato_assinado: { s: "feito" },
  };
  assert.equal(contractCleared(t), false);
  assert.equal(stageDone(contrato, t, {}), false);
});

test("'não se aplica' no pagamento conta como resolvido", () => {
  const t: TaskMap = {
    contrato: { s: "feito" },
    contrato_assinado: { s: "feito" },
    pagamento: { s: "na" },
  };
  assert.equal(contractCleared(t), true);
});

test("o card só sai de Contrato quando as três marcações estão feitas", async () => {
  const { autoAdvance } = await import("./process.ts");
  assert.equal(
    autoAdvance("contrato", { contrato: { s: "feito" } }, {}),
    "contrato",
  );
  assert.equal(
    autoAdvance(
      "contrato",
      {
        contrato: { s: "feito" },
        contrato_assinado: { s: "feito" },
        pagamento: { s: "feito" },
      },
      {},
    ),
    "anamnese",
  );
});
