import { test } from "node:test";
import assert from "node:assert/strict";
import { cost, full, init, reordered, show, step, type Action, type State } from "../src/playgrounds/linux-io-uring-and-async-io/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("io_uring: small reads from disk take about as long with a ring as with a pool, for far less CPU", () => {
  const one = cost("one", "small", 64), pool = cost("pool", "small", 64), ring = cost("ring", "small", 64);
  assert.ok(one.time / ring.time > 20, "many at once is the big win");
  assert.ok(ring.time < pool.time && pool.time / ring.time < 1.3, `${pool.time} ${ring.time}`);
  assert.ok(pool.time > 700 && pool.time < 900);
  assert.deepEqual([pool.calls, ring.calls], [256, 4]);
  assert.ok(pool.asking / ring.asking > 40);
});

test("io_uring: one read per call saves nothing", () => {
  const ring = cost("ring", "small", 1), one = cost("one", "small", 1);
  assert.equal(ring.calls, one.calls);
  assert.ok(ring.time >= one.time);
});

test("io_uring: with large reads the disk's speed decides", () => {
  for (const d of [8, 64]) assert.equal(cost("ring", "large", d).time, cost("pool", "large", d).time);
  assert.ok(cost("one", "large", 64).time > cost("ring", "large", 64).time);
});

test("io_uring: with cached data the gain is small and a pool loses", () => {
  const one = cost("one", "cached", 64).time, ring = cost("ring", "cached", 64).time;
  assert.ok(ring < one && one / ring < 1.4);
  assert.ok(cost("pool", "cached", 64).time > one);
});

test("io_uring: the rings by hand, one call for five reads and results in any order", () => {
  let s = play(init(), ...Array(5).fill({ type: "queue" }));
  assert.equal(s.ring.calls, 0);
  s = play(s, { type: "enter" }, { type: "enter" });
  assert.equal(s.ring.calls, 1, "nothing left to submit");
  s = play(s, { type: "finish", id: 4 }, { type: "finish", id: 4 }, { type: "finish", id: 2 });
  assert.deepEqual(s.ring.cq, [4, 2]);
  assert.equal(reordered(s.ring), true);
  s = play(s, { type: "collect" }, { type: "collect" });
  assert.deepEqual([s.ring.got, s.ring.cq, s.ring.calls], [[4, 2], [], 1]);
  s = play(s, ...Array(9).fill({ type: "queue" }));
  assert.ok(full(s.ring));
  assert.equal(s.ring.sq.length, 5, "three reads are still on the disk");
});

test("io_uring: controls and labels", () => {
  const s = play(init(), { type: "predict", value: "little" }, { type: "run" }, { type: "predict", value: "much" }, { type: "load", value: "large" }, { type: "depth", value: 8 });
  assert.deepEqual([s.prediction, s.ran, s.load, s.depth], ["little", true, "large", 8]);
  assert.deepEqual([show(3.25), show(749), show(3040), show(20800)], ["3.3 µs", "749 µs", "3.0 ms", "21 ms"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
