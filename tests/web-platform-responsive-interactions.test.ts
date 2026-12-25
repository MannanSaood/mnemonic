import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNT, GOOD, effort, init, simulate, step, total, worst } from "../src/playgrounds/web-platform-responsive-interactions/model.ts";

test("responsive-interactions: waiting grows from key to key, as in the lesson", () => {
  const keys = simulate({ way: "all", rows: "all", device: "phone" });
  assert.ok(keys.every((k, i) => !i || k.wait > keys[i - 1].wait));
  const last = keys[4];
  assert.equal(worst(keys), last);
  assert.ok(Math.abs(total(last) - 930) < 10 && Math.abs(last.wait - 660) < 10, JSON.stringify(last));
});

test("responsive-interactions: letter first is within the limit on the phone", () => {
  assert.ok(total(worst(simulate({ way: "first", rows: "all", device: "phone" }))) < 30);
});

test("responsive-interactions: a fast computer hides the problem", () => {
  assert.ok(total(worst(simulate({ way: "all", rows: "all", device: "own" }))) < GOOD);
});

test("responsive-interactions: fifty rows help a common word and not a rare one", () => {
  assert.ok(effort("chair", "fifty").looked < COUNT / 10);
  assert.equal(effort("4999", "fifty").looked, COUNT);
});

test("responsive-interactions: keys are collected for each setting", () => {
  const key = { wait: 1, work: 2, draw: 3 };
  let s = step(init(), { type: "key", setup: init().setup, key });
  s = step(s, { type: "key", setup: init().setup, key });
  s = step(s, { type: "key", setup: { ...init().setup, way: "first" }, key });
  assert.deepEqual(s.runs.map((r) => r.keys.length), [2, 1]);
  assert.equal(step(s, { type: "start" }).runs.length, 1);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
