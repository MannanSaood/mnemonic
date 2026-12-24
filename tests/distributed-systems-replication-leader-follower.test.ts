import { test } from "node:test";
import assert from "node:assert/strict";
import { best, confirmed, has, init, orphans, outcome, step, type Action, type State } from "../src/playgrounds/distributed-systems-replication-leader-follower/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const five: Action = { type: "pay", count: 5 };
const kill: Action = { type: "kill" };

test("replication: five payments, the leader dies, one confirmed payment is gone on follower 1", () => {
  const s = run(init(), five, kill, { type: "promote", follower: "f1" });
  assert.equal(outcome(s, "async").confirmed, 5);
  assert.deepEqual(outcome(s, "async").lost, [5]);
  assert.ok(s.done.includes("asyncLoss"));
});

test("replication: one confirmation is enough only if that follower takes over", () => {
  const dead = run(init(), five, kill);
  assert.equal(best(dead), "f1");
  const good = run(dead, { type: "promote", follower: "f1" });
  assert.deepEqual(outcome(good, "semi").lost, []);
  assert.deepEqual(outcome(good, "semi").ghosts, [4], "row 4 arrived, its confirmation did not");
  const bad = run(dead, { type: "promote", follower: "f2" });
  assert.deepEqual(outcome(bad, "semi").lost, [2, 3]);
  assert.ok(bad.done.includes("semiLoss"));
});

test("replication: waiting for both loses nothing, whoever takes over", () => {
  for (const wait of [0, 100, 200, 500]) for (const follower of ["f1", "f2"] as const) {
    const s = run(init(), five, { type: "wait", ms: wait }, kill, { type: "promote", follower });
    assert.deepEqual(outcome(s, "sync").lost, []);
  }
});

test("replication: a confirmed semi-synchronous write is always on the follower with the longest log", () => {
  for (const f2 of [20, 60, 200, 400]) for (const wait of [0, 40, 90]) {
    const s = run(init(), { type: "rtt", follower: "f2", ms: f2 }, five, { type: "rtt", follower: "f1", ms: 400 }, five, { type: "wait", ms: wait }, kill);
    assert.deepEqual(outcome(s, "semi", best(s)).lost, []);
  }
});

test("replication: a stopped follower blocks the all-followers rule and not the one-follower rule", () => {
  const s = run(init(), { type: "toggle", follower: "f2" }, five, { type: "wait", ms: 1000 });
  assert.equal(outcome(s, "sync").stuck, 5);
  assert.equal(confirmed(s, "semi"), 5);
  assert.ok(s.done.includes("blocked"));
  const back = run(s, { type: "toggle", follower: "f2" }, { type: "wait", ms: 1000 });
  assert.equal(outcome(back, "sync").waiting, 0, "it catches up and the payments are confirmed");
  assert.equal(has(back, "f2"), 5);
});

test("replication: with both followers stopped, only the asynchronous rule still confirms", () => {
  const s = run(init(), { type: "toggle", follower: "f1" }, { type: "toggle", follower: "f2" }, five, { type: "wait", ms: 1000 });
  assert.equal(confirmed(s, "async"), 5);
  assert.equal(confirmed(s, "semi"), 0);
  assert.equal(run(s, kill, { type: "promote", follower: "f1" }).phase, "dead", "a stopped follower cannot be promoted");
});

test("replication: the wait is the price", () => {
  const s = run(init(), five, { type: "wait", ms: 1000 });
  assert.equal(outcome(s, "async").wait, 2);
  assert.equal(outcome(s, "semi").wait, 60);
  assert.equal(outcome(s, "sync").wait, 200);
});

test("replication: the old leader comes back with a different row at the same position", () => {
  const s = run(init(), five, kill, { type: "promote", follower: "f1" }, { type: "pay", count: 2 }, { type: "return" });
  assert.deepEqual(orphans(s), [5]);
  assert.deepEqual(s.fresh, [5, 6]);
  assert.equal(s.phase, "returned");
});

test("replication: controls are ignored after the crash, and reset restores the start", () => {
  const s = run(init(), five, kill);
  assert.equal(run(s, five, { type: "wait", ms: 500 }), s);
  assert.equal(run(init(), kill).phase, "running", "nothing to lose yet");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
