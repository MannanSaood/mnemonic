import { test } from "node:test";
import assert from "node:assert/strict";
import { COPY_AT, compare, copyEnd, init, log, right, source, step, target, total, type Action, type State } from "../src/playgrounds/data-engineering-change-capture-ingestion/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const from = (position: number): Action => ({ type: "from", position });
const faults = (s: State) => compare(s).filter((r) => r.fault).map((r) => `${r.id} ${r.fault}`);

test("cdc: from the point of the copy everything is right, with either way of writing", () => {
  const s = run(init(), from(COPY_AT));
  assert.equal(total(source(s)), 220);
  assert.equal(right(s), true);
  assert.equal(right(step(s, { type: "write", value: "insert" })), true);
});
test("cdc: from the end of the copy, what happened meanwhile is lost", () => {
  assert.deepEqual(faults(run(init(), from(copyEnd(init())))), ["O1 gone", "O2 old", "O6 missing"]);
});
test("cdc: from the oldest entry, inserts double and a write by key does not", () => {
  const s = run(init(), from(0));
  assert.equal(right(s), true);
  const i = step(s, { type: "write", value: "insert" });
  assert.deepEqual(faults(i), ["O5 twice"]);
  assert.equal(total(target(i)), 270);
});
test("cdc: a restart repeats events, harmless only by key", () => {
  const s = run(init(), from(COPY_AT), { type: "again", on: true });
  assert.equal(right(s), true);
  assert.deepEqual(faults(step(s, { type: "write", value: "insert" })), ["O6 twice"]);
});
test("cdc: polling misses the delete and the change made by hand", () => {
  assert.deepEqual(faults(run(init(), { type: "mode", value: "poll" })), ["O1 gone", "O3 old"]);
});
test("cdc: the reader's own changes keep the rules, at most three, reset", () => {
  let s = run(init(), from(copyEnd(init())), { type: "do", op: "insert" }, { type: "do", op: "change" }, { type: "do", op: "delete" }, { type: "do", op: "insert" });
  assert.equal(s.extra.length, 3);
  assert.equal(s.from, copyEnd(s));
  assert.equal(right(s), false);
  s = step(s, from(COPY_AT));
  assert.equal(right(s), true);
  assert.equal(log(s).at(-1)!.phase, "after");
  assert.equal(right(run(init(), { type: "do", op: "delete" }, { type: "do", op: "delete" }, { type: "do", op: "delete" }, from(COPY_AT))), true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
