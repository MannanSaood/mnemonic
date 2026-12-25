import { test } from "node:test";
import assert from "node:assert/strict";
import { AWAY, init, longRequest, operation, result, step } from "../src/playgrounds/api-design-long-running-operations/model.ts";

test("operations: a short timeout starts three exports and delivers none", () => {
  const { long, op } = result(step(init(), { type: "start" }));
  assert.deepEqual([long.jobs.length, long.burnt, long.gotAt], [3, 18, null]);
  assert.deepEqual([op.jobs.length, op.burnt, op.gotAt], [1, 6, 6]);
});
test("operations: a long timeout works until the laptop closes", () => {
  assert.deepEqual([longRequest(6, 15, "none").burnt, longRequest(6, 15, "none").gotAt], [6, 6]);
  const l = longRequest(6, 15, "laptop");
  assert.equal(l.jobs.length, 2);
  assert.equal(l.jobs[0].reason, "laptop");
  assert.equal(l.gotAt, 3 + AWAY + 6);
});
test("operations: the operation is found again and runs once", () => {
  const o = operation(6, "laptop");
  assert.deepEqual([o.jobs.length, o.burnt, o.gotAt], [1, 6, 8]);
  assert.equal(operation(12, "laptop").gotAt, 12, "back before the end");
  assert.equal(operation(6, "none").calls, 73);
});
test("operations: only the operation stops when it is cancelled", () => {
  assert.equal(longRequest(6, 15, "cancel").burnt, 6);
  assert.equal(operation(6, "cancel").burnt, 2);
  for (let w = 1; w <= 12; w++) for (let t = 1; t <= 15; t++) for (const e of ["none", "laptop", "cancel"] as const) { const l = longRequest(w, t, e); assert.ok(l.jobs.length >= 1 && l.jobs.length <= 3); }
});
