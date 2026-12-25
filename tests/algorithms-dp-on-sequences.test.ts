import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIVE, atEnd, best, canGo, edits, explain, inMemory, init, moveOf, pathCost, step, straight, summary, table, traceback,
  type Action, type Cell, type State,
} from "../src/playgrounds/algorithms-dp-on-sequences/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const walk = (s: State, cells: Cell[]) => run(s, ...cells.map(([i, j]): Action => ({ type: "cell", i, j })));

/** Try every path outright, as an independent check. */
function brute(want: string[], replace: number, i = 0, j = 0): number {
  if (i === LIVE.length && j === want.length) return 0;
  let low = Infinity;
  if (i < LIVE.length) low = Math.min(low, 1 + brute(want, replace, i + 1, j));
  if (j < want.length) low = Math.min(low, 1 + brute(want, replace, i, j + 1));
  if (i < LIVE.length && j < want.length) low = Math.min(low, (LIVE[i] === want[j] ? 0 : replace) + brute(want, replace, i + 1, j + 1));
  return low;
}

test("edit grid: the opening case takes 2 calls, and 5 by position", () => {
  const s = init();
  assert.equal(best(s), 2);
  assert.equal(pathCost(s, straight()), 5);
  assert.deepEqual(edits(s.want, traceback(s)), ["insert 25", "delete 9090"]);
});

test("edit grid: the table agrees with trying every path, for every rule moved to the top and both prices", () => {
  for (const replace of [1, 2] as const) for (const rule of init().want) {
    const s = run(init(), { type: "front", rule }, { type: "replace", cost: replace });
    assert.equal(best(s), brute(s.want, replace));
    assert.equal(pathCost(s, traceback(s)), best(s));
  }
});

test("edit grid: only neighbouring steps are possible, and pressing the path goes back", () => {
  let s = init();
  assert.ok(canGo(s, [0, 1]) && canGo(s, [1, 0]) && canGo(s, [1, 1]) && !canGo(s, [2, 1]));
  s = walk(s, [[0, 1], [1, 2], [5, 5], [2, 3]]);
  assert.equal(s.path.length, 4);
  assert.equal(pathCost(s, s.path), 1);
  s = walk(s, [[0, 1]]);
  assert.deepEqual(s.path, [[0, 0], [0, 1]]);
  assert.equal(moveOf(s.want, [1, 1], [0, 0]), null);
});

test("scenario 1: the diagonal costs 5, the path that steps right first costs 2", () => {
  const diagonal = walk(init(), [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6]]);
  assert.ok(atEnd(diagonal));
  assert.equal(pathCost(diagonal, diagonal.path), 5);
  const good = walk(init(), [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 5], [6, 6]]);
  assert.equal(pathCost(good, good.path), 2);
  assert.match(summary(step(good, { type: "fill" })), /nothing beats it.*found 2, and position by position needs 5.*49 cells/);
});

test("scenario 2: a filled cell explains itself from its three neighbours", () => {
  const s = run(init(), { type: "fill" }, { type: "cell", i: 1, j: 1 });
  assert.equal(explain(s, s.focus!), "443 and 25 differ. Replace: 0 + 1. Delete 443: 1 + 1. Insert 25: 1 + 1. The lowest is 1.");
  assert.match(explain(s, [1, 2]), /Keep it and take over the 1/);
  assert.match(explain(s, [0, 3]), /3 inserts/);
  assert.match(explain(s, [1, 0]), /1 delete\./);
});

test("scenario 3: with two rows the number stays and the plan is gone", () => {
  const s = run(init(), { type: "fill" }, { type: "twoRows", on: true });
  assert.equal(best(s), 2);
  assert.ok(!inMemory(s, 4) && inMemory(s, 5));
  const part = traceback(s, 2);
  assert.ok(part.length >= 2 && part[0][0] === 5);
  assert.match(summary(s), /2 calls are enough.*plan needs the whole table/);
  assert.equal(step(s, { type: "cell", i: 0, j: 0 }), s);
});

test("scenario 4: one changed port is one call either way, and two when a replacement costs two", () => {
  const s = run(init(), { type: "preset", preset: "port" });
  assert.equal(best(s), 1);
  assert.equal(pathCost(s, straight()), 1);
  assert.match(summary(step(s, { type: "fill" })), /just as good/);
  assert.equal(best(run(s, { type: "replace", cost: 2 })), 2);
});

test("edit grid: moving the last rule to the top is a delete and an insert", () => {
  const s = run(init(), { type: "preset", preset: "port" }, { type: "front", rule: "6379" });
  assert.equal(edits(s.want, traceback(s)).filter((e) => e.startsWith("insert 6379") || e === "delete 6379").length, 2);
  assert.equal(table(["a"], ["a"], 1)[1][1], 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(run(init(), { type: "fill" }, { type: "predict", value: "5" }).prediction, null);
});
