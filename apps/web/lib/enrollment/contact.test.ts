import assert from "node:assert/strict";
import { test } from "node:test";

import {
  familyEmail,
  familyEmails,
  familyPhone,
  familyPhones,
} from "./contact.ts";

test("contato principal vem primeiro", () => {
  const fam = {
    fam_celular: "81 1",
    fin_celular: "81 2",
    mae_celular: "81 3",
    fam_email: "a@x",
    mae_email: "b@x",
  };
  assert.equal(familyPhone(fam), "81 1");
  assert.equal(familyEmail(fam), "a@x");
});

test("sem contato principal, usa a mãe, depois o pai", () => {
  assert.equal(
    familyPhone({
      fam_celular: " ",
      mae_celular: "(81) 90000-0000",
      pai_celular: "81 9",
    }),
    "(81) 90000-0000",
  );
  assert.equal(familyEmail({ pai_email: "pai@x" }), "pai@x");
  assert.equal(familyPhone({}), "");
  assert.equal(familyPhone(null), "");
});

test("lista sem repetir", () => {
  assert.deepEqual(
    familyPhones({ fam_celular: "1", mae_celular: "1", pai_celular: "2" }),
    ["1", "2"],
  );
  assert.deepEqual(familyEmails({ fam_email: "A@x", mae_email: "a@x" }), [
    "A@x",
  ]);
});
