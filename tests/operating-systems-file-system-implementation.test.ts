import { test } from "node:test";
import assert from "node:assert/strict";
import { FIRST, MAX_NEW, canDo, fill, found, init, kindOf, step, usedData, type Action, type Op, type State } from "../src/playgrounds/operating-systems-file-system-implementation/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const op = (o: Op): Action => ({ type: "op", op: o });
const solve = () => run(init(), ...FIRST.map((t): Action => ({ type: "press", block: t.block })));

test("one small file needs 8 blocks, inode and contents in turn", () => {
  assert.deepEqual(FIRST.map((t) => t.block), [3, 12, 4, 9, 5, 20, 6, 15]);
  assert.deepEqual(FIRST.map((t) => kindOf(t.block)), ["table", "data", "table", "data", "table", "data", "table", "data"]);
  assert.equal(found(solve()), true);
});

test("a block that nothing points to yet is refused", () => {
  const s = run(init(), { type: "press", block: 3 }, { type: "press", block: 15 });
  assert.equal(s.at, 1);
  assert.equal(s.wrong, 15);
  assert.equal(s.misses, 1);
  assert.equal(run(s, { type: "press", block: 12 }).wrong, null);
  assert.equal(canDo(s, "create"), false);
});

test("what is in memory is not read again", () => {
  const s = solve();
  assert.deepEqual(run(s, op("again")).last!.reads, []);
  assert.deepEqual(run(s, op("sibling")).last!.reads, [17]);
  assert.deepEqual(run(s, op("otherDay")).last!.reads, [21, 7, 16]);
});

test("creating a file writes 6 different blocks, appending writes 2 or 3", () => {
  const s = run(solve(), op("create"));
  assert.equal(new Set(s.last!.writes).size, 6);
  assert.equal(s.last!.reads.length, 2);
  let a = run(solve(), op("append"));
  assert.deepEqual(a.last!.writes, [23, 6]);
  a = run(a, op("append"));
  assert.equal(a.last!.writes.length, 3);
  const tail = a.tail;
  a = run(a, op("append"));
  assert.deepEqual(a.last!.writes, [tail, 6]);
  assert.deepEqual(a.seen.append, { reads: 1, writes: 2 });
});

test("no block is ever given out twice, and the limits hold", () => {
  let s = solve();
  for (let i = 0; i < 2 * MAX_NEW; i++) s = run(s, op("create"), op("append"));
  assert.equal(s.created, MAX_NEW);
  assert.equal(s.appended, MAX_NEW);
  assert.equal(new Set(usedData(s)).size, usedData(s).length);
  assert.equal(s.taken.length, MAX_NEW + MAX_NEW / 2);
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("small files run out of inodes at a quarter of the space, large ones run out of space", () => {
  assert.deepEqual(fill(2), { files: 32_768_000, inodes: 1, space: 0.25, out: "inodes" });
  assert.equal(fill(8).space, 0.5);
  assert.equal(fill(64).out, "space");
  assert.equal(fill(64).inodes, 0.25);
});
