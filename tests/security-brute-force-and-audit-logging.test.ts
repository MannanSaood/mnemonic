import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ATTACKS, goals, init, plan, refused, extra, simulate, step, sums,
  type Action, type Attack, type Defence,
} from "../src/playgrounds/security-brute-force-and-audit-logging/model.ts";

const none: Defence = { account: false, address: false, site: false, devices: false };
const all: Defence = { account: true, address: true, site: true, devices: true };
const sim = (a: Attack, d: Partial<Defence> = {}) => ({ n: 1, ...simulate(a, { ...none, ...d }) });

test("brute force: four attacks make the same 40 guesses, and without counters each opens something", () => {
  for (const a of ["deep", "deepSpread", "spray", "spraySpread"] as const) {
    assert.equal(plan(a).length, 40);
    const r = sim(a);
    assert.equal(r.checked, 40);
    assert.deepEqual(r.opened, a.startsWith("deep") ? [2] : [5, 1]);
    assert.equal(refused(r), 0);
  }
});

test("brute force: the account counter stops a row and never sees a spray (the predict answer)", () => {
  for (const a of ["deep", "deepSpread"] as const) {
    const r = sim(a, { account: true });
    assert.equal(r.checked, 5);
    assert.equal(r.opened.length, 0);
    assert.equal(refused(r), 1); // the owner of C pays for it
  }
  for (const a of ["spray", "spraySpread"] as const) {
    const r = sim(a, { account: true });
    assert.equal(r.checked, 40);
    assert.equal(r.opened.length, 2);
    assert.ok(Math.max(...sums(r.cells).rows) < 5);
  }
});

test("brute force: the address counter stops a column, and spreading the addresses avoids it", () => {
  const one = sim("spray", { address: true });
  assert.deepEqual([one.checked, one.opened.length, refused(one)], [10, 0, 2]);
  assert.equal(refused(sim("spray", { address: true, devices: true })), 1);
  for (const a of ["deepSpread", "spraySpread"] as const) assert.equal(sim(a, { address: true }).checked, 40);
});

test("brute force: only the total sees a spray from ten addresses, and it sees it late", () => {
  const both = sim("spraySpread", { account: true, address: true });
  assert.equal(both.checked, 40);
  const total = sim("spraySpread", { site: true });
  assert.equal(total.stopped.site > 0, true);
  assert.deepEqual(total.opened, [5]);
  assert.deepEqual([refused(total), extra(total)], [0, 10]);
});

test("brute force: the lock is a weapon, until known devices are counted apart", () => {
  const r = sim("lockout", { account: true });
  assert.deepEqual([r.opened.length, refused(r)], [0, 10]);
  assert.equal(refused(sim("lockout", { account: true, devices: true })), 1);
  assert.equal(refused(sim("deep", { account: true, devices: true })), 0);
});

test("brute force: with everything on, one very common password still falls", () => {
  assert.deepEqual(ATTACKS.map((a) => sim(a.id, all).opened.length), [0, 0, 0, 1, 0]);
});

test("brute force: the guided scenarios complete every goal", () => {
  const go: Action[] = [
    { type: "run" }, { type: "attack", attack: "spray" }, { type: "run" },
    { type: "attack", attack: "lockout" }, { type: "run" }, { type: "toggle", key: "devices" }, { type: "run" },
    { type: "toggle", key: "address" }, { type: "toggle", key: "site" }, { type: "attack", attack: "spraySpread" }, { type: "run" },
  ];
  const s = go.reduce(step, init());
  assert.deepEqual(goals(s), { held: true, past: true, weapon: true, spared: true, left: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
