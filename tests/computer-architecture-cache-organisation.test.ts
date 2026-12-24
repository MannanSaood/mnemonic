import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ROWS, SETS, WAYS, address, compare, cycles, found, init, measure, split, step, towers,
  type Action, type State,
} from "../src/playgrounds/computer-architecture-cache-organisation/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const row = (value: number): Action => ({ type: "row", value });
const check: Action = { type: "check" };

test("cache sets: an address splits into offset, set and tag", () => {
  assert.deepEqual(split(0), { offset: 0, set: 0, tag: 0 });
  assert.deepEqual(split(4096 + 64 * 5 + 3), { offset: 3, set: 5, tag: 1 });
});

test("cache sets: rows of 512 counters all land in one set", () => {
  assert.equal(new Set(Array.from({ length: ROWS }, (_, s) => split(address(512, s)).set)).size, 1);
  assert.equal(Math.max(...towers(512)), ROWS);
  assert.ok(ROWS < SETS * WAYS / 8, "the lines need under an eighth of the cache");
});

test("cache sets: the predict answer, 500 repeats without a miss and 512 misses every read", () => {
  assert.equal(measure(500, "sets").laterMisses, 0);
  assert.equal(measure(512, "sets").laterMisses, 60);
  assert.equal(cycles(measure(500, "sets")), 240);
  assert.equal(cycles(measure(512, "sets")), 840);
});

test("cache sets: padding the row by one line spreads the counters out", () => {
  const r = measure(520, "sets");
  assert.equal(r.laterMisses, 0);
  assert.equal(r.setsUsed, 60);
});

test("cache sets: 640 and 1024 also miss every read, and 513 is the smallest fix", () => {
  assert.equal(measure(640, "sets").setsUsed, 4);
  assert.equal(measure(640, "sets").laterMisses, 60);
  assert.equal(measure(1024, "sets").laterMisses, 60);
  assert.equal(measure(513, "sets").laterMisses, 0);
  assert.equal(Math.max(...towers(513)), WAYS, "513 fits with nothing to spare");
});

test("cache sets: a cache of the same size without sets does not miss at 512", () => {
  assert.equal(measure(512, "any").laterMisses, 0);
});

test("cache sets: the reader's runs tick off the goals and end in a comparison", () => {
  const s = play(init(), check, row(512), check, row(1024), check, row(513), check, row(512), { type: "kind", value: "any" }, check);
  assert.deepEqual(found(s), { thrash: true, smallest: true, counterfactual: true });
  const c = compare(s)!;
  assert.equal(c.worst.laterMisses, 60);
  assert.equal(c.best.laterMisses, 0);
  assert.equal(compare(init()), null);
  assert.equal(play(s, row(9999)).row, 1100);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
