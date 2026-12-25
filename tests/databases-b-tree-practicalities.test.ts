import { test } from "node:test";
import assert from "node:assert/strict";
import { CAP, MAX_WEEKS, density, failed, init, insertAll, keyOf, rebuild, removeWhere, rows, step, summary, type Action, type Index, type State } from "../src/playgrounds/databases-b-tree-practicalities/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const weeks = (n: number): Action => ({ type: "weeks", n });
const valid = (ix: Index) => {
  const keys = ix.leaves.flatMap((l) => l.entries.map((e) => e.key));
  assert.deepEqual(keys, [...keys].sort((a, b) => a - b));
  ix.leaves.forEach((l, i) => {
    assert.ok(l.entries.length <= CAP);
    const next = ix.leaves[i + 1];
    for (const e of l.entries) assert.ok(e.key >= l.low && (!next || e.key < next.low));
    if (next) assert.ok(l.entries.length > 0);
  });
};

test("b-tree upkeep: rising keys pack pages, random keys need more pages and touch more", () => {
  const s = run(init(), weeks(1));
  assert.equal(rows(s.rising), 120);
  assert.equal(rows(s.random), 120);
  assert.deepEqual([s.rising.leaves.length, s.random.leaves.length], [14, 20]);
  assert.ok(s.random.touched > s.rising.touched);
  assert.ok(s.rising.leaves.slice(0, -1).every((l) => l.entries.length === 9));
});

test("b-tree upkeep: scattered survivors hold nearly every page of the rising index", () => {
  const s = run(init(), { type: "guess", guess: "small" }, weeks(8), weeks(8));
  assert.equal(s.revealed, true);
  assert.equal(rows(s.rising), 300);
  assert.equal(rows(s.random), 300);
  assert.deepEqual([s.rising.leaves.length, density(s.rising)], [194, 15]);
  assert.deepEqual([s.random.leaves.length, density(s.random)], [70, 43]);
  valid(s.rising); valid(s.random);
  assert.match(summary(s)!, /same 300 rows\. The rising keys need 194 pages, 15% full, and the random keys 70, 43% full/);
});

test("b-tree upkeep: purging whole weeks turns it round", () => {
  const s = run(init(), weeks(8), weeks(8), { type: "purge", purge: "move" }, weeks(1));
  assert.equal(rows(s.rising), 120);
  assert.equal(s.rising.leaves.length, 14);
  assert.equal(s.random.leaves.length, 60);
  assert.equal(s.rising.file, 207); // the file keeps its size
  assert.match(summary(s)!, /whole weeks/);
  valid(s.rising); valid(s.random);
  assert.equal(run(s, { type: "rebuild" }).rising.file, 12);
});

test("b-tree upkeep: a full rebuild makes random keys split, spare room softens it", () => {
  const at = (fill: 100 | 70) => run(init(), weeks(8), weeks(8), { type: "fill", fill }, { type: "rebuild" });
  assert.equal(at(100).random.leaves.length, 30);
  assert.equal(at(70).random.leaves.length, 43);
  const full = run(at(100), weeks(1)), loose = run(at(70), weeks(1));
  assert.deepEqual([full.storm, loose.storm], [{ fill: 100, splits: 32 }, { fill: 70, splits: 10 }]);
  assert.equal(full.rising.splits, 14); // the right edge does not care
  assert.match(summary(full)!, /rebuild at 100%, the random index split 32 pages/);
});

test("b-tree upkeep: a rebuild does not last while the purge stays the same", () => {
  let s = run(init(), weeks(8), weeks(8), { type: "rebuild" });
  assert.equal(s.rising.leaves.length, 30);
  s = run(s, weeks(8));
  assert.ok(s.rising.leaves.length > 110);
});

test("b-tree upkeep: single operations keep order and page rules", () => {
  const e = (id: number) => ({ id, key: keyOf("rising", id) });
  const start: Index = { leaves: [{ low: -1, entries: [] }], file: 1, touched: 0, splits: 0 };
  let ix = insertAll(start, [0, 2, 4, 6, 8, 10, 12, 14, 16, 18].map(e));
  assert.equal(ix.leaves.length, 1);
  const mid = insertAll(ix, [e(5)]);
  assert.deepEqual(mid.leaves.map((l) => l.entries.length), [6, 5]);
  const edge = insertAll(ix, [e(20)]);
  assert.deepEqual(edge.leaves.map((l) => l.entries.length), [9, 2]);
  assert.equal(start.leaves[0].entries.length, 0); // input untouched
  ix = removeWhere(edge, (id) => id < 18);
  assert.equal(ix.leaves.length, 1);
  assert.equal(ix.leaves[0].low, -1); // the neighbour takes over the key range
  assert.equal(removeWhere(ix, () => true).leaves.length, 1); // never the rightmost page
  assert.equal(rebuild(removeWhere(ix, () => true), 100).leaves.length, 1);
  assert.equal(failed(3), true);
});

test("b-tree upkeep: limits, locked guess, reset", () => {
  let s = run(init(), weeks(40));
  assert.equal(s.week, MAX_WEEKS);
  assert.equal(step(s, { type: "guess", guess: "grows" }).guess, null);
  const fresh = init();
  assert.equal(step(fresh, { type: "rebuild" }), fresh);
  assert.equal(summary(fresh), null);
  s = step(s, { type: "reset" });
  assert.deepEqual(s, init());
});
