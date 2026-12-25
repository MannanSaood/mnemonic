import { test } from "node:test";
import assert from "node:assert/strict";
import { cleaned, init, lost, plan, step, type Guards, type Input, type State } from "../src/playgrounds/reliability-automation-and-reconciliation/model.ts";

const setup = (input: Input, ...guards: (keyof Guards)[]): State => guards.reduce((s, guard) => step(s, { type: "guard", guard }), step(init(), { type: "input", input }));
const once = (s: State) => step(s, { type: "run" });

test("automation: an empty list deletes everything without a guard", () => {
  const s = once(init());
  assert.equal(s.gone.length, 100);
  assert.equal(lost(s), 97);
});

test("automation: the size check refuses large plans, wrong or right", () => {
  for (const input of ["empty", "zone", "project"] as const) {
    const s = once(setup(input, "size"));
    assert.ok(s.last!.stopped && s.gone.length === 0, input);
  }
  const ok = step(once(setup("project", "size")), { type: "approve" });
  assert.deepEqual([lost(ok), cleaned(ok)], [0, 25]);
});

test("automation: a small mistake passes the size check, and traffic catches most of it", () => {
  const s = once(setup("rename", "size"));
  assert.deepEqual([s.last!.planned, lost(s)], [7, 4]);
  assert.equal(lost(once(setup("rename", "size", "traffic"))), 1);
});

test("automation: a limit per run only slows the damage down", () => {
  let s = setup("zone", "cap");
  for (let i = 0; i < 4; i++) s = once(s);
  assert.equal(s.gone.length, 12);
  assert.ok(lost(s) > 0);
  while (plan(s).length) s = once(s);
  assert.equal(lost(s), 29);
});

test("automation: a correct list, refill and reset", () => {
  const s = once(setup("good"));
  assert.deepEqual([lost(s), cleaned(s)], [0, 3]);
  assert.equal(step(s, { type: "refill" }).gone.length, 0);
  assert.equal(step(s, { type: "approve" }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
