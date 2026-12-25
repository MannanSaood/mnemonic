import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, step, type Action, type Rule, type State } from "../src/playgrounds/api-design-webhooks/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const on = (...r: Rule[]): Action[] => r.map((rule) => ({ type: "rule", rule }));

test("webhooks: without checks four parcels are wrong", () => {
  const r = result(run(init(), { type: "all" }));
  assert.equal(r.wrong, 4);
  assert.equal(r.finished, true);
});
test("webhooks: signature, time and ids leave the wrong order", () => {
  const s = run(init(), ...on("signature", "time", "ids"), { type: "all" });
  assert.equal(result(s).wrong, 1);
  assert.equal(result(s).parcels.ord_83, 1);
  assert.ok(s.sawOrder);
});
test("webhooks: asking for the current state is enough for the parcels", () => {
  const r = result(run(init(), ...on("ask"), { type: "all" }));
  assert.deepEqual([r.wrong, r.parcels.ord_81, r.lookups], [0, 1, 6]);
  assert.equal(result(run(init(), ...on("ask", "signature", "time", "ids"), { type: "all" })).lookups, 3);
});
test("webhooks: slow work before the answer brings one more repeat", () => {
  const s = run(init(), ...on("fast"), { type: "all" });
  assert.equal(result(s).msgs.length, 7);
  assert.equal(result(s).parcels.ord_81, 3);
});
