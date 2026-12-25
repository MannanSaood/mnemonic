import { test } from "node:test";
import assert from "node:assert/strict";
import { PLANS, allJudged, count, init, losesData, plans, ruleScore, score, step, stops, type State } from "../src/playgrounds/delivery-and-cloud-checking-infrastructure/model.ts";

test("the dangerous plan is the shortest, and it is the rename", () => {
  assert.deepEqual(PLANS.filter(losesData).map((p) => p.id), ["rename"]);
  assert.equal(count(PLANS[0]), 34);
  assert.equal(Math.min(...PLANS.map(count)), 2);
});
test("each rule does what the lesson says", () => {
  assert.deepEqual(ruleScore("none"), { lost: true, needless: 0 });
  assert.deepEqual(ruleScore("size"), { lost: true, needless: 1 });
  assert.deepEqual(ruleScore("delete"), { lost: false, needless: 2 });
  assert.deepEqual(ruleScore("data"), { lost: false, needless: 0 });
});
test("a moved block makes the rename harmless", () => {
  const p = plans(step(init(), { type: "moved" })).find((x) => x.id === "rename")!;
  assert.equal(count(p), 0); assert.equal(stops("data", p), false);
});
test("approving everything loses the database", () => {
  let s: State = init();
  for (const p of PLANS) s = step(s, { type: "judge", id: p.id, value: "ok" });
  assert.ok(allJudged(s)); assert.deepEqual(score(s), { lost: true, needless: 0 });
  for (const p of PLANS) s = step(s, { type: "judge", id: p.id, value: "stop" });
  assert.deepEqual(score(s), { lost: false, needless: 3 });
});
