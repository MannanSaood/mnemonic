import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, ORDERS, allTried, init, interruptions, isBad, play, revealed, sessions, step, verdict, type Action, type State } from "../src/playgrounds/concurrency-testing-concurrent-programs/model.ts";

const T = "concurrency-testing-concurrent-programs: ";
const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const run: Action = { type: "run" };

test(T + "there are 252 orders, sorted by interruptions, and 200 of them redeem twice", () => {
  assert.equal(new Set(ORDERS).size, 252);
  assert.ok(ORDERS.every((o, i) => i === 0 || interruptions(ORDERS[i - 1]) <= interruptions(o)));
  assert.equal(ORDERS.filter((o) => isBad(o, "bug")).length, 200);
  assert.equal(ORDERS.filter((o) => isBad(o, "fixed")).length, 0);
  // the two orders without an interruption are fine, one interruption is enough for the bug
  assert.deepEqual(ORDERS.filter((o) => interruptions(o) === 0).map((o) => isBad(o, "bug")), [false, false]);
  assert.ok(ORDERS.some((o) => interruptions(o) === 1 && isBad(o, "bug")));
});

test(T + "a plain test runs 100 times, covers 2 orders and stays green with either check", () => {
  let s = go(init(), { type: "guess", guess: "50" }, run);
  assert.equal(String(s.seen.length), ANSWER);
  assert.equal(s.failedAt, null);
  assert.ok(revealed(s));
  assert.equal(go(s, { type: "guess", guess: "2" }).guess, "50");
  s = go(s, { type: "set", set: { check: "once" } }, run);
  assert.equal(s.failedAt, null);
  assert.equal(s.seen.length, 2);
});

test(T + "the weak check stays green while vouchers are redeemed twice", () => {
  const s = go(init(), { type: "set", set: { runner: "pauses" } }, run);
  assert.equal(s.failedAt, null);
  assert.ok(s.doubled > 50);
  assert.equal(verdict(s)!.good, false);
  assert.ok(ORDERS.every((o) => play(o, "bug").used), "the voucher always ends up used");
});

test(T + "with the right check, random pauses and every order both find it within a few runs", () => {
  for (const runner of ["pauses", "every"] as const) {
    const s = go(init(), { type: "set", set: { runner, check: "once" } }, run);
    assert.ok(s.failedAt !== null && s.failedAt <= 5, `${runner} ${s.failedAt}`);
    assert.equal(step(s, run), s, "a failed test stops");
  }
});

test(T + "on the fixed code only 'every order' reaches the end", () => {
  let s = go(init(), { type: "set", set: { runner: "every", check: "once", code: "fixed" } }, run, run, run);
  assert.ok(allTried(s) && s.runs === 252 && s.failedAt === null);
  s = go(init(), { type: "set", set: { runner: "pauses", check: "once", code: "fixed" } }, run, run, run);
  assert.ok(s.seen.length < 252 && s.failedAt === null);
});

test(T + "earlier tests are remembered, and reset forgets them", () => {
  const s = go(init(), run, { type: "set", set: { check: "once" } }, { type: "set", set: { runner: "every" } }, run);
  assert.equal(sessions(s).length, 2);
  assert.equal(sessions(go(s, { type: "reset" })).length, 0);
});
