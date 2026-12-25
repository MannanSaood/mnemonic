import { test } from "node:test";
import assert from "node:assert/strict";
import { CASE_IDS, LOCK_IDS, init, outcome, revealed, solved, step, type CaseId, type LockId } from "../src/playgrounds/linux-kernel-synchronisation/model.ts";

const verdict = (c: CaseId, l: LockId) => outcome(c, l).verdict;

test("kernel synchronisation: a handler that shares a plain spinlock hangs the CPU", () => {
  assert.equal(verdict("counter", "spin"), "stuck");
  assert.equal(verdict("counter", "irqsave"), "good");
  assert.equal(verdict("counter", "mutex"), "wrong");
});

test("kernel synchronisation: a holder that waits needs a mutex", () => {
  assert.equal(verdict("config", "mutex"), "good");
  assert.equal(verdict("config", "spin"), "stuck");
  assert.equal(verdict("config", "irqsave"), "stuck");
});

test("kernel synchronisation: RCU is for data that is mostly read", () => {
  assert.equal(verdict("routes", "rcu"), "good");
  assert.equal(verdict("routes", "spin"), "slow");
  assert.equal(verdict("queue", "rcu"), "wrong");
});

test("kernel synchronisation: each case has exactly one good answer, and they all differ", () => {
  const good = CASE_IDS.map((c) => LOCK_IDS.filter((l) => verdict(c, l) === "good"));
  assert.ok(good.every((g) => g.length === 1));
  assert.equal(new Set(good.flat()).size, 4);
});

test("kernel synchronisation: playing the scenarios", () => {
  let s = step(init(), { type: "guess", value: "ever" });
  assert.ok(!revealed(s));
  s = step(s, { type: "lock", value: "spin" });
  assert.ok(revealed(s));
  for (const [c, l] of [["counter", "irqsave"], ["queue", "spin"], ["config", "mutex"], ["routes", "rcu"]] as const) s = step(step(s, { type: "case", value: c }), { type: "lock", value: l });
  assert.equal(solved(s), 4);
});
