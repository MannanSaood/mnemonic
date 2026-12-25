import { test } from "node:test";
import assert from "node:assert/strict";
import { TRUTH, challengeDone, count, honest, init, run, step, type On, type Part } from "../src/playgrounds/testing-xunit-from-scratch/model.ts";

const on = (...p: Part[]): On => ({ catch: p.includes("catch"), cleanup: p.includes("cleanup"), fresh: p.includes("fresh") });

test("xunit: alone, exactly one of the five tests fails", () => {
  assert.deepEqual(Object.keys(TRUTH).filter((k) => !TRUTH[k]), ["pop returns the oldest job"]);
});

test("xunit: a plain loop ends at the first failure", () => {
  const r = run(on());
  assert.equal(count(r, "skipped"), 2);
  assert.ok(r.folderLeft);
});

test("xunit: catching alone turns the leftovers into false alarms", () => {
  assert.equal(count(run(on("catch")), "false"), 2);
  const shared = run(on("catch", "cleanup"));
  assert.ok(!shared.folderLeft);
  assert.match(shared.lines[3].message, /size is 3/);
});

test("xunit: all three parts give the truth in both orders", () => {
  assert.ok(honest(run(on("catch", "cleanup", "fresh"))));
  assert.ok(honest(run(on("catch", "cleanup", "fresh"), true)));
  assert.ok(!honest(run(on("catch", "fresh"))));
});

test("xunit: challenges and reset", () => {
  let s = step(step(init(), { type: "predict", value: "none" }), { type: "run" });
  for (const part of ["catch", "cleanup", "fresh"] as const) s = step(s, { type: "toggle", part });
  assert.ok(challengeDone(s, "honest") && !challengeDone(s, "order"));
  s = step(s, { type: "order" });
  assert.ok(challengeDone(s, "order"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
