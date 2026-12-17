import assert from "node:assert/strict";
import { test } from "node:test";

import { applyActivesoftSync, mergeStudent } from "./activesoft.ts";
import type { Student } from "./types.ts";

const base: Student = { id: "1", name: "Aluno", left: false };

test("saída marcada à mão não é desfeita pela importação", () => {
  const cur: Student = { id: "1", name: "Aluno", left: true, leftAt: "2026-12-16", leftManual: true };
  const m = mergeStudent(cur, base);
  assert.equal(m.left, true);
  assert.equal(m.leftManual, true);
  assert.equal(m.leftAt, "2026-12-16");
});

test("saída que veio do ActiveSoft volta quando o ActiveSoft diz ativo", () => {
  const cur: Student = { id: "1", name: "Aluno", left: true, leftAt: "2026-12-01" };
  assert.equal(mergeStudent(cur, base).left, false);
});

test("a importação não conta como 'voltou' quem saiu à mão", () => {
  const r = applyActivesoftSync(
    [{ id: "1", name: "Aluno", birthDate: null, roomName: "Junior 4A", period: "2027", status: "Cursando", statusType: "A" }],
    [{ id: "1", name: "Aluno", left: true, leftManual: true }],
    [],
  );
  assert.equal(r.countBack, 0);
  assert.equal(r.students[0]!.left, true);
});
