import { test } from "node:test";
import assert from "node:assert/strict";
import { BUDGET, FLAWS, ORDER, caught, caughtBy, challengeDone, days, fits, init, reaction, step, type Measure } from "../src/playgrounds/security-secure-development-lifecycle/model.ts";

const toggle = (s: ReturnType<typeof init>, ...ms: Measure[]) => ms.reduce((x, measure) => step(x, { type: "toggle", measure }), s);

test("secure development: the expensive test alone finds three of eight", () => {
  assert.equal(caught(["pentest"]), 3);
  assert.equal(days(["pentest"]), 5);
});

test("secure development: four small checks find six within the budget", () => {
  const p: Measure[] = ["design", "analysis", "deps", "fuzz"];
  assert.equal(caught(p), 6);
  assert.ok(days(p) <= BUDGET);
});

test("secure development: nothing finds the flaw that is published later", () => {
  const late = FLAWS.find((f) => f.later)!;
  assert.equal(caughtBy(late, ORDER), null);
  assert.equal(reaction(["inventory"]), "1 hour");
});

test("secure development: every check finds something that no other check finds", () => {
  for (const m of ORDER.filter((x) => x !== "inventory")) assert.ok(FLAWS.some((f) => f.seenBy.length === 1 && f.seenBy[0] === m), m);
});

test("secure development: the budget holds, challenges and reset", () => {
  let s = step(step(init(), { type: "predict", value: "3" }), { type: "release" });
  assert.ok(!fits(s.picks, "fuzz"));
  assert.equal(toggle(s, "fuzz"), s);
  s = toggle(s, "pentest", "design", "analysis", "deps", "fuzz");
  assert.ok(challengeDone(s, "six") && !challengeDone(s, "ready"));
  s = toggle(s, "fuzz", "inventory");
  assert.ok(challengeDone(s, "ready"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
