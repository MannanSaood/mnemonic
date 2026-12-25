import { test } from "node:test";
import assert from "node:assert/strict";
import { COLUMNS, columnStore, encoded, init, rowStore, step, summary, why, type Action, type State } from "../src/playgrounds/databases-row-vs-column-storage/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("row vs column: the report reads 8 row blocks and 3 column blocks", () => {
  assert.equal(rowStore(init()).touched, 0);
  const s = run(init(), { type: "guess", guess: "3" }, { type: "op", op: "report" });
  assert.equal(rowStore(s).touched, 8);
  assert.equal(columnStore(s).touched, 3);
  assert.equal(rowStore(s).needed, columnStore(s).needed); // both find the same 48 values
  assert.match(why(s), /80 values nobody asked for/);
  assert.match(summary(s)!, /1024 bytes from rows and 384 from columns, 2\.7 times less/);
});

test("row vs column: loading one order turns the result around", () => {
  const s = run(init(), { type: "op", op: "load" });
  assert.equal(rowStore(s).touched, 1);
  assert.equal(columnStore(s).touched, 8);
  assert.equal(columnStore(s).needed, 8);
  assert.equal(s.seen, false);
});

test("row vs column: adding an order touches every column", () => {
  const s = run(init(), { type: "op", op: "add" }, { type: "compress", compress: true });
  assert.equal(rowStore(s).touched, 1);
  assert.equal(columnStore(s).touched, 8);
  assert.match(why(s), /packed again/);
});

test("row vs column: asking for every column removes the advantage", () => {
  let s = run(init(), { type: "op", op: "report" });
  for (const column of COLUMNS) if (!s.columns.includes(column)) s = step(s, { type: "column", column });
  assert.equal(columnStore(s).bytes, rowStore(s).bytes);
  assert.match(summary(s)!, /the same amount/);
  assert.match(why(s), /lost its advantage/);
});

test("row vs column: encodings pick the smallest form", () => {
  assert.deepEqual(encoded([7, 7, 7, 7, 7, 7, 7, 7]), { how: "runs", bytes: 9 });
  assert.deepEqual(encoded(["a", "b", "c", "a", "b", "c", "a", "b"]), { how: "dictionary", bytes: 26 });
  assert.deepEqual(encoded([1, 2, 3, 4]), { how: "plain", bytes: 32 });
  const s = run(init(), { type: "op", op: "report" }, { type: "compress", compress: true });
  // day in 4 runs (36), region as a 3-word dictionary (28), total stays plain (128)
  assert.equal(columnStore(s).bytes, 36 + 28 + 128);
  assert.equal(rowStore(s).bytes, 1024);
});

test("row vs column: the first run is fixed, one column always stays, reset", () => {
  let s = run(init(), { type: "column", column: "tax" });
  assert.deepEqual(s, init());
  s = run(s, { type: "op", op: "report" }, { type: "guess", guess: "8" }, { type: "column", column: "day" }, { type: "column", column: "region" }, { type: "column", column: "total" });
  assert.equal(s.guess, null);
  assert.deepEqual(s.columns, ["total"]);
  assert.equal(run(s, { type: "order", order: 99 }).order, 15);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
