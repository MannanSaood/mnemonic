import { test } from "node:test";
import assert from "node:assert/strict";
import { USES, best, cost, init, lost, step, sum, type Action, type State } from "../src/playgrounds/data-engineering-batch-or-stream/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const plan = (s: State) => USES.map((_, i) => best(s, i));

test("batch or stream: one use needs seconds, two need ten minutes, three a night", () => {
  assert.deepEqual(plan(init()), ["sec", "ten", "ten", "day", "day", "day"]);
});
test("batch or stream: all live loses nothing and costs more than the best plan", () => {
  const s = run(init(), { type: "run" }), live = sum(s), low = sum(s, (i) => best(s, i));
  assert.deepEqual(live, { running: 24000, delay: 0, total: 24000 });
  assert.equal(low.total, 4000 + 400 + 1000 + 400 + 300);
  assert.ok(sum(init()).total > live.total); // and a night for everything is worse still
});
test("batch or stream: who acts changes the cost of the same delay", () => {
  const staff = 2;
  assert.equal(lost(staff, "hour", "ten"), 0);
  assert.equal(lost(staff, "program", "ten"), 83);
  const s = run(init(), { type: "actor", use: staff, value: "program" });
  assert.equal(best(s, staff), "ten");
  assert.equal(best(run(init(), { type: "actor", use: staff, value: "week" }), staff), "day");
});
test("batch or stream: a cheaper stream wins more uses, and never the weekly report", () => {
  const s = run(init(), { type: "sec", value: 1000 });
  assert.deepEqual(plan(s), ["sec", "sec", "ten", "day", "day", "day"]);
  assert.equal(best(run(init(), { type: "sec", value: 200 }), 4), "day");
  assert.equal(cost(s, 0, "sec"), 1000);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
