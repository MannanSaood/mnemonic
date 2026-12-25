import { test } from "node:test";
import assert from "node:assert/strict";
import { badRow, chainDone, chainWrong, comparisons, count, init, refused, runChain, step, tableDone, tableWrong, wanted, type Action } from "../src/playgrounds/code-craft-table-driven-methods/model.ts";

const play = (...as: Action[]) => as.reduce(step, init());

test("tables: a line at the end of the chain is never reached and 1.5 kg keeps the old fee", () => {
  const s = play({ type: "line", zone: "home", at: 3 });
  assert.equal(runChain(s.chain.home, 15), 900);
  assert.equal(wanted("home", 15), 650);
  assert.equal(s.shadowed, true);
  // home and EU 1.1 to 2.0, plus the old slip at 5.0 kg to the EU
  assert.equal(count(chainWrong(s)), 21);
});

test("tables: the right place in both chains leaves only the old 5.0 kg slip", () => {
  let s = play({ type: "line", zone: "home", at: 1 }, { type: "line", zone: "eu", at: 1 });
  assert.deepEqual(chainWrong(s), [{ zone: "eu", from: 50, to: 50, got: 2800, want: 1600 }]);
  s = step(s, { type: "op", zone: "eu", i: 2 });
  assert.equal(chainDone(s), true);
  assert.deepEqual([s.edits.chain, s.worst], [3, 11]);
  assert.deepEqual(comparisons(s), { chain: 8, table: 1 });
});

test("tables: moving the line works in both directions", () => {
  const s = play({ type: "line", zone: "home", at: 3 }, { type: "line", zone: "home", at: 1 });
  assert.deepEqual(s.chain.home.map((l) => l.upTo), [10, 20, 50, 200]);
  const t = step(s, { type: "line", zone: "home", at: 4 });
  assert.deepEqual(t.chain.home.map((l) => l.upTo), [10, 50, 200, 20]);
});

test("tables: one row serves both zones", () => {
  const s = play({ type: "row", at: 1 });
  assert.equal(tableDone(s), true);
  assert.equal(s.edits.table, 1);
});

test("tables: a misplaced row stops the start, and without the check it is as silent as the chain", () => {
  let s = play({ type: "row", at: 3 });
  assert.equal(badRow(s), 3);
  assert.equal(refused(s), true);
  s = step(s, { type: "guard" });
  assert.equal(refused(s), false);
  assert.equal(count(tableWrong(s)), 20);
});

test("tables: one wrong comparison in the lookup hits every limit at once", () => {
  const s = play({ type: "row", at: 1 }, { type: "tableOp" });
  assert.equal(count(tableWrong(s)), 8);
});
