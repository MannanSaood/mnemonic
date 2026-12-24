import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, caught, done, every, exec, finish, init, revealed, start, step, type Action, type Setup, type State, type Who } from "../src/playgrounds/go-internals-race-detector/model.ts";

const T = "go-internals-race-detector: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const plain: Setup = { fail: false, fixHits: false, fixErr: false };
const play = (s: Setup, order: string) => [...order].reduce((e, c) => exec(s, e, "HF".indexOf(c) as Who), start());

test(T + "handler first: the unlock happens to order hits, so the bug stays silent", () => {
  const e = finish(plain, start(), 0);
  assert.equal(e.reports.length, 0);
  assert.equal(e.read.hits, 1);
});

test(T + "flusher first: the same code is reported", () => {
  const e = finish(plain, start(), 1);
  assert.deepEqual(e.reports.map((r) => r.v), ["hits"]);
});

test(T + "a race is reported although the flusher read the right count", () => {
  const e = play(plain, "FFHFFHH");
  assert.ok(done(plain, e));
  assert.equal(e.read.hits, 1);
  assert.deepEqual(e.reports.map((r) => r.v), ["hits"]);
});

test(T + "all orders: 22 of 23 report hits, and lastErr is found in all 40 once the request fails", () => {
  assert.deepEqual(every(plain), { orders: 23, reported: 22 });
  assert.deepEqual(every({ ...plain, fail: true }), { orders: 40, reported: 40 });
});

test(T + "with hits fixed, no order finds lastErr until the failing path runs", () => {
  assert.deepEqual(every({ ...plain, fixHits: true }), { orders: 5, reported: 0 });
  assert.deepEqual(every({ ...plain, fixHits: true, fail: true }), { orders: 10, reported: 10 });
});

test(T + "with both under the lock nothing is reported in any order", () => {
  for (const fail of [false, true]) assert.equal(every({ fail, fixHits: true, fixErr: true }).reported, 0);
});

test(T + "Lock picks up what Unlock left, and a held lock blocks", () => {
  const e = play(plain, "HHH");
  assert.deepEqual(e.mutex, [1, 0]);
  assert.deepEqual(e.clocks[0], [2, 0]);
  assert.deepEqual(exec(plain, e, 1).clocks[1], [1, 1]);
  const held = play(plain, "HH");
  assert.equal(exec(plain, held, 1), held);
});

test(T + "the playground: a clean run, then a report, reveals the prediction", () => {
  let s = run(init(), { type: "guess", guess: "none" }, { type: "finish", first: 0 });
  assert.equal(revealed(s), false);
  s = run(s, { type: "finish", first: 1 });
  assert.ok(revealed(s));
  assert.equal(ANSWER, "run");
  assert.deepEqual(caught(s), ["hits"]);
  s = run(s, { type: "set", fail: true }, { type: "finish", first: 0 }, { type: "every" });
  assert.deepEqual(caught(s), ["hits", "lastErr"]);
  assert.equal(s.past.length, 3);
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test(T + "stepping by hand and finishing record one run each", () => {
  let s = init();
  for (const c of "HHHFFFF") s = step(s, { type: "step", who: "HF".indexOf(c) as Who });
  assert.equal(s.past.length, 1);
  assert.equal(s.past[0].order, "HHHFFFF");
  s = run(s, { type: "again" }, { type: "step", who: 1 }, { type: "finish", first: 0 });
  assert.equal(s.past.length, 2);
});
