import { test } from "node:test";
import assert from "node:assert/strict";
import { COLUMNS, LATE, LEAVERS, LIVE, TEST, hits, init, learn, step } from "../src/playgrounds/machine-learning-data-leakage/model.ts";

const all = COLUMNS.map((c) => c.id), honest = all.filter((id) => !LATE.includes(id));

test("leakage: with all columns the test finds 100 and the launch 20", () => {
  assert.equal(hits(all, TEST), 100);
  assert.equal(hits(all, LIVE), 20);
});
test("leakage: without the late columns the test drops to 45 and the launch doubles to 41", () => {
  assert.equal(hits(honest, TEST), 45);
  assert.equal(hits(honest, LIVE), 41);
});
test("leakage: taking out only one late column does not repair it", () => {
  for (const id of LATE) {
    const used = all.filter((x) => x !== id);
    assert.ok(hits(used, TEST) >= 95);
    assert.ok(hits(used, LIVE) < 41);
  }
});
test("leakage: both groups hold 100 leavers, and unused columns carry no weight", () => {
  for (const g of [TEST, LIVE]) assert.equal(g.filter((c) => c.left).length, LEAVERS);
  assert.deepEqual(learn(honest)[all.indexOf("reason")], { on: 0, off: 0 });
});
test("leakage: columns can be taken out and put back in order", () => {
  let s = step(init(), { type: "toggle", id: "reason" });
  assert.equal(s.used.length, 9);
  s = step(s, { type: "toggle", id: "reason" });
  assert.deepEqual(s.used, all);
  s = step(s, { type: "launch" });
  assert.equal(s.tries[0].live, 20);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
