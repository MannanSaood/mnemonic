import { test } from "node:test";
import assert from "node:assert/strict";
import { TRUE_TOTAL, init, step, table, total, type Action, type State } from "../src/playgrounds/data-engineering-layers-of-transformation/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const both: Action[] = [{ type: "fix", rule: "refund" }, { type: "fix", rule: "country" }, { type: "rebuild" }];

test("layers: before the repair both tables say 100 and the truth is 290", () => {
  assert.equal(TRUE_TOTAL, 290);
  assert.equal(total(table(init(), "result")), 100);
  assert.equal(total(table(init(), "raw")), 100);
});
test("layers: the events repair everything, the result only what the source still has", () => {
  const s = run(init(), ...both);
  assert.equal(total(table(s, "raw")), 290);
  assert.equal(total(table(s, "result")), 120);
  assert.deepEqual(table(s, "result").filter((r) => r.repaired).map((r) => r.order), ["P7"]);
});
test("layers: a source that keeps the whole month saves the other team too", () => {
  assert.equal(total(table(run(init(), ...both, { type: "keep", days: 31 }), "result")), 290);
  assert.equal(total(table(run(init(), ...both, { type: "keep", days: 0 }), "result")), 100);
});
test("layers: a second fault can be repaired later, only from the events", () => {
  let s = run(init(), { type: "fix", rule: "refund" }, { type: "rebuild" });
  assert.equal(total(table(s, "raw")), 180);
  s = run(s, { type: "fix", rule: "country" });
  assert.equal(total(table(s, "raw")), 180); // nothing changes before the next build
  assert.equal(total(table(step(s, { type: "rebuild" }), "raw")), 290);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
