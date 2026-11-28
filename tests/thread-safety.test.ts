import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANSWER, FULL, SEATS, blocked, canStep, explore, finished, init, loggedOut, overSold, revealed, seatsUsed, step,
  type Action, type State, type Tid,
} from "../src/playgrounds/thread-safety/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const st = (t: Tid): Action => ({ type: "step", t });
const steps = (s: State, order: string) => run(s, ...order.split(" ").map((t) => st(t as Tid)));
const mode = (m: State["mode"]): Action => ({ type: "mode", mode: m });

test("thread-safety: one login at a time keeps both invariants", () => {
  const s = steps(init(), "T1 T1 T1 T2 T3 T3");
  assert.ok(finished(s));
  assert.equal(s.th.T1.result, "ana-1");
  assert.equal(s.th.T2.result, "ana-1", "the second tab gets the same token");
  assert.equal(s.th.T3.result, FULL, "ben finds both seats taken");
  assert.equal(seatsUsed(s), SEATS);
  assert.equal(overSold(s), false);
  assert.deepEqual(loggedOut(s), []);
  assert.equal(revealed(s), false);
});

test("thread-safety: two size checks before either put oversell the plan, with every call thread-safe", () => {
  const s = steps(init(), "T1 T3 T1 T3 T1 T3");
  assert.equal(seatsUsed(s), 3);
  assert.ok(overSold(s));
  assert.equal(s.found.overSold, 1);
  assert.ok(revealed(s));
  assert.equal(ANSWER, "yes");
});

test("thread-safety: two gets before either put log ana's first tab out", () => {
  const s = steps(init(), "T1 T2 T1 T2 T1 T2");
  assert.equal(s.th.T1.result, "ana-1");
  assert.equal(s.sessions.ana, "ana-2", "tab 2 overwrote tab 1's token");
  assert.deepEqual(loggedOut(s), ["T1"]);
  assert.equal(s.found.loggedOut, 1);
});

test("thread-safety: putIfAbsent fixes the lost token but not the oversold seat", () => {
  let s = steps(run(init(), mode("putIfAbsent")), "T1 T2 T1 T2 T1 T2");
  assert.equal(s.th.T2.result, "ana-1", "putIfAbsent returns the stored token");
  assert.deepEqual(loggedOut(s), []);
  s = steps(run(s, { type: "restart" }), "T1 T3 T1 T3 T1 T3");
  assert.ok(overSold(s), "the size check is still a separate step");
  const e = explore("putIfAbsent");
  assert.equal(e.loggedOut, 0);
  assert.ok(e.overSold > 0);
});

test("thread-safety: under one lock another login waits, and only the six serial orders remain", () => {
  let s = steps(run(init(), mode("lock")), "T1");
  assert.equal(s.lock, "T1");
  assert.ok(blocked(s, "T3"));
  assert.equal(run(s, st("T3")), s, "a blocked thread cannot step");
  s = steps(s, "T1 T1");
  assert.equal(s.lock, null);
  const e = explore("lock");
  assert.equal(e.orders, 6);
  assert.equal(e.overSold + e.loggedOut, 0);
});

test("thread-safety: replaying a breaking order under the lock cannot break it", () => {
  const bad = explore("naive").firstOverSold!;
  assert.ok(bad);
  let s = run(init(), { type: "replay", order: bad });
  assert.ok(overSold(s));
  s = run(s, mode("lock"), { type: "replay", order: bad });
  assert.ok(finished(s));
  assert.equal(overSold(s), false);
  assert.deepEqual(loggedOut(s), []);
});

test("thread-safety: the immutable snapshot lets steps interleave, but a stale CAS retries", () => {
  let s = steps(run(init(), mode("snapshot")), "T1 T3 T1 T3 T1");
  assert.equal(s.sessions.ana, "ana-1");
  s = steps(s, "T3");
  assert.equal(s.th.T3.retries, 1, "ben's compare-and-swap saw a newer snapshot");
  s = steps(s, "T3 T3");
  assert.equal(s.th.T3.result, FULL, "the retry sees both seats taken");
  assert.equal(canStep(s, "T2"), true);
  const e = explore("snapshot");
  assert.ok(e.orders > explore("lock").orders, "far more orders than the lock allows");
  assert.equal(e.overSold + e.loggedOut, 0);
  assert.ok(e.retries > 0);
});

test("thread-safety: most naive orders break an invariant", () => {
  const e = explore("naive");
  assert.equal(e.orders, 1128);
  assert.ok(e.overSold > e.orders / 2);
  assert.ok(e.loggedOut > 0);
  assert.ok(e.ok > 0, "some orders are fine, which is why tests pass");
  const s = run(init(), { type: "explore" });
  assert.ok(revealed(s));
  assert.equal(s.explored.naive?.orders, 1128);
});
