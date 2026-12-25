import { test } from "node:test";
import assert from "node:assert/strict";
import { DAYS, LINE, PER_DAY, chance, firstStop, init, many, needed, revealed, step, test as run, verdict } from "../src/playgrounds/machine-learning-offline-and-online/model.ts";

const found = (lift: 0 | 0.004, rule: "daily" | "end") => many(lift, rule).filter((v) => v !== "none").length;

test("ab: a daily look finds winners between equal sides in a quarter of the tests", () => {
  assert.equal(found(0, "daily"), 50);
  assert.equal(found(0, "end"), 11);
});
test("ab: one look at the end still finds a real difference most of the time", () => {
  assert.equal(many(0.004, "end").filter((v) => v === "win").length, 169);
});
test("ab: the first test shown looks like a win on day 5 and is none at the end", () => {
  const days = run(init().seed, 0);
  assert.equal(firstStop(days), 5);
  assert.equal(verdict(days[4].z), "win");
  assert.equal(verdict(days[DAYS - 1].z), "none");
});
test("ab: the length fits the rule of thumb", () => {
  assert.equal(needed(0.04, 0.004), 38400);
  assert.ok(DAYS * PER_DAY >= 38400);
  assert.ok(Math.abs(chance(LINE) - 0.05) < 0.0001);
});
test("ab: the state ends on the last day and shows the answer after 200 daily tests", () => {
  const s = step(init(), { type: "day", by: DAYS });
  assert.equal(s.day, DAYS); assert.equal(s.stopped, true);
  assert.equal(revealed(step(s, { type: "run", rule: "daily" })), true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
