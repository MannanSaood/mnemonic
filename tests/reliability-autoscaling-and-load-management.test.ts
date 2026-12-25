import { test } from "node:test";
import assert from "node:assert/strict";
import { ceiling, init, simulate, step } from "../src/playgrounds/reliability-autoscaling-and-load-management/model.ts";

const run = (max: number, pool = 20, early = false, cache = false) => simulate({ max, pool, early, cache });
const mid = (r: ReturnType<typeof run>) => Math.round(r.seconds[100].served);

test("autoscaling: more pods serve fewer buyers when the database is the limit", () => {
  assert.equal(mid(run(48)), 225);
  assert.equal(run(48).topConnections, 640);
  assert.equal(mid(run(6)), 300);
  assert.equal(mid(run(12)), 600);
  assert.ok(run(12).served > run(24).served && run(24).served > run(48).served);
});

test("autoscaling: starting early fills the gap at the opening", () => {
  assert.ok(run(12, 20, true).served - run(12).served > 12000);
});

test("autoscaling: with the whole path widened nobody is left out", () => {
  const r = run(24, 10, true, true);
  assert.equal(r.missed, 0);
  assert.ok(run(24, 10, true).missed > 0, "a smaller pool alone is not enough");
});

test("autoscaling: the ceiling is the tighter of rate and connections", () => {
  assert.equal(ceiling(20, false), 12);
  assert.equal(ceiling(5, false), 12);
  assert.equal(ceiling(20, true), 12);
  assert.equal(ceiling(10, true), 24);
});

test("autoscaling: start opens the sale with 48 pods, and reset clears it", () => {
  let s = step(step(init(), { type: "predict", value: "less" }), { type: "start" });
  assert.equal(s.config.max, 48);
  assert.equal(step(s, { type: "predict", value: "all" }).prediction, "less");
  s = step(s, { type: "set", patch: { max: 12 } });
  assert.equal(s.seen.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
