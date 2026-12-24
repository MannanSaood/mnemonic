import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOADS, count, faults, init, scoreKey, step, waiting,
  type Action, type State,
} from "../src/playgrounds/operating-systems-demand-paging-and-replacement/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const AUTO = ["fifo", "lru", "clock", "opt"] as const;

test("FIFO gets worse with a fourth frame on the nightly reports", () => {
  const s = run(init(), { type: "run" }, { type: "set", frames: "4" }, { type: "run" });
  assert.equal(s.scores[scoreKey("nightly", "fifo", "3")], 9);
  assert.equal(s.scores[scoreKey("nightly", "fifo", "4")], 10);
});

test("the other policies on the nightly reports", () => {
  const { scores } = run(init(), { type: "fill" });
  const pair = (p: (typeof AUTO)[number]) => [scores[scoreKey("nightly", p, "3")], scores[scoreKey("nightly", p, "4")]];
  assert.deepEqual(pair("lru"), [10, 8]);
  assert.deepEqual(pair("clock"), [9, 10]);
  assert.deepEqual(pair("opt"), [7, 6]);
});

test("LRU keeps the busy page, FIFO does not, and LRU fails on a loop one page too big", () => {
  assert.equal(faults(LOADS.hot.refs, 3, "lru"), 7);
  assert.equal(faults(LOADS.hot.refs, 3, "fifo"), 8);
  assert.equal(faults(LOADS.loop.refs, 3, "lru"), 12);
  assert.equal(faults(LOADS.loop.refs, 3, "opt"), 6);
  assert.equal(faults(LOADS.loop.refs, 4, "lru"), 4);
});

test("on every sequence tried, LRU and Optimal never get worse with memory, and Optimal is never beaten", () => {
  let x = 7;
  for (let k = 0; k < 300; k++) {
    const refs = Array.from({ length: 14 }, () => { x = (x * 48271) % 2147483647; return x % 6; });
    for (const p of ["lru", "opt"] as const) for (let f = 1; f < 6; f++) assert.ok(faults(refs, f + 1, p) <= faults(refs, f, p));
    for (const p of AUTO) for (let f = 1; f < 6; f++) assert.ok(faults(refs, f, "opt") <= faults(refs, f, p));
  }
});

test("the reader picks victims, and the best choices match Optimal", () => {
  let s = run(init(), { type: "set", policy: "you" }, { type: "run" });
  assert.equal(waiting(s), true);
  assert.equal(s.rows.length, 3);
  assert.equal(run(s, { type: "next" }), s); // nothing moves until a page is chosen
  while (waiting(s)) {
    const future = LOADS.nightly.refs.slice(s.rows.length + 1);
    const far = s.sim.slots.map((x) => { const i = future.indexOf(x.page); return i < 0 ? 99 : i; });
    s = run(s, { type: "evict", frame: far.indexOf(Math.max(...far)) }, { type: "run" });
    if (s.rows.length === 12) break;
  }
  assert.equal(count(s), 7);
  assert.equal(s.scores[scoreKey("nightly", "you", "3")], 7);
});

test("one access at a time gives the same count, and reset clears everything", () => {
  let s = run(init(), { type: "set", policy: "clock" });
  for (let i = 0; i < 12; i++) s = run(s, { type: "next" });
  assert.equal(count(s), 9);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
