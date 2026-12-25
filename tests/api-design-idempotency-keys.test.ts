import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX, danger, init, result, simulate, step, type Action, type State } from "../src/playgrounds/api-design-idempotency-keys/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("keys: a retry during the payment pays twice when the key is saved last", () => {
  const s = run(init(), { type: "retry", at: 150 });
  assert.equal(result(s).payments, 2);
  assert.equal(s.found, 1);
  assert.equal(result(init()).payments, 1, "a late retry finds the key");
});
test("keys: a crash between payment and key lets even a late retry pay again", () => {
  assert.equal(simulate("separate", "same", 700, 320).payments, 2);
  assert.equal(simulate("separate", "same", 700, 200).payments, 1);
  assert.equal(simulate("separate", "same", 700, 500).payments, 1, "a crash after the save only loses the reply");
});
test("keys: one transaction pays once for every retry time and every crash", () => {
  for (let retry = 0; retry <= MAX; retry += 10) for (const crash of [null, ...Array.from({ length: 81 }, (_, i) => i * 10)]) assert.equal(simulate("together", "same", retry, crash).payments, 1, `${retry} ${crash}`);
});
test("keys: a fresh key defeats both designs", () => {
  for (const d of ["separate", "together"] as const) assert.equal(simulate(d, "fresh", 600, null).payments, 2);
  assert.ok(danger(run(init(), { type: "keys", value: "fresh" })).every(Boolean));
  assert.ok(danger(run(init(), { type: "design", value: "together" })).every((x) => !x));
});
