import { test } from "node:test";
import assert from "node:assert/strict";
import { cycle, finished, init, queue, step, summary, waitsFor, type Action, type State } from "../src/playgrounds/databases-locking-and-deadlocks/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const next = (tx: number): Action => ({ type: "next", tx });
const ALL: Action = { type: "all" };

test("deadlock: opposite orders close a circle, and the database aborts one", () => {
  let s = run(init(), { type: "guess", guess: "queue" }, next(0), next(1), next(0));
  assert.equal(cycle(s), null);
  assert.equal(waitsFor(s, 0), 1);
  s = step(s, next(1));
  assert.deepEqual(cycle(s), [0, 1]);
  assert.equal(step(s, next(0)), s);
  assert.equal(s.revealed, false);
  s = step(s, { type: "wait" });
  assert.equal(s.revealed, true);
  assert.equal(s.txs[0].status, "failed");
  assert.equal(s.txs[1].status, "ready"); // it was given the lamp
  assert.equal(s.holder.lamp, 1);
  assert.match(s.log[0].text, /40P01/);
  s = step(s, next(1));
  assert.equal(finished(s), true);
  assert.deepEqual(s.runs[0], { shop: "two", sorted: false, retry: false, placed: 1, failed: 1, aborts: 1, ms: 1040 });
  assert.match(summary(s)!, /1 of your 2 orders were placed, and 1 customer got an error, after 1\.04 seconds/);
});

test("deadlock: the same code is fine when the statements fall well", () => {
  const s = run(init(), next(0), next(0), next(0), next(1), next(1), next(1));
  assert.equal(s.runs[0].aborts, 0);
  assert.match(summary(s)!, /lucky order/);
});

test("deadlock: three carts of which no two are reversed still form a circle", () => {
  const s = run(init(), { type: "shop", shop: "three" }, next(0), next(1), next(2), next(0), next(1), next(2));
  assert.deepEqual(cycle(s), [0, 1, 2]);
  const done = step(s, ALL);
  assert.equal(done.runs[0].placed, 2);
  assert.equal(done.runs[0].failed, 1);
});

test("deadlock: a retry places every order, one second late", () => {
  for (const shop of ["two", "three"] as const) {
    const s = run(init(), { type: "shop", shop }, { type: "retry", on: true }, ALL);
    const r = s.runs[0];
    assert.deepEqual([r.failed, r.aborts], [0, 1]);
    assert.ok(r.ms > 1000 && r.ms < 1200);
    assert.match(summary(s)!, /The retry saved the order/);
  }
});

test("deadlock: with sorted rows no interleaving of statements makes a circle", () => {
  for (const shop of ["two", "three"] as const) {
    const seen = new Set<string>();
    const walk = (s: State) => {
      const key = JSON.stringify([s.txs.map((t) => [t.at, t.status]), s.holder]);
      if (seen.has(key)) return;
      seen.add(key);
      assert.equal(cycle(s), null);
      if (finished(s)) return;
      const ready = s.txs.flatMap((t, i) => (t.status === "ready" ? [i] : []));
      assert.ok(ready.length > 0);
      for (const i of ready) walk(step(s, next(i)));
    };
    walk(run(init(), { type: "shop", shop }, { type: "sorted", on: true }));
    assert.ok(seen.size > 5);
  }
});

test("deadlock: sorted runs report the gain, waiting rows queue, reset", () => {
  let s = run(init(), ALL, { type: "sorted", on: true });
  assert.equal(s.ms, 0);
  s = run(s, next(0), next(1));
  assert.deepEqual(queue(s, "desk"), [1]);
  s = step(s, ALL);
  assert.match(summary(s)!, /against 1\.04 with a deadlock\. Everyone took the rows in the same order/);
  assert.equal(step(s, ALL), s);
  assert.equal(step(s, { type: "guess", guess: "abort" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
