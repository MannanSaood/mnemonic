import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_HOURS, NAMES, covers, entries, fetches, init, indexPages, openCount, size, step, summary, tablePages, type Action, type State } from "../src/playgrounds/databases-covering-and-partial-indexes/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const HOUR: Action = { type: "hour" }, VACUUM: Action = { type: "vacuum" };
const visits = (s: State) => NAMES.map((n) => tablePages(s, n).size);

test("covering: on a clean table only the plain index visits the table", () => {
  const s = init();
  assert.equal(openCount(s), 24);
  assert.deepEqual(visits(s), [24, 0, 0]);
  assert.equal(fetches(s, "plain").length, 24);
  assert.deepEqual(NAMES.map((n) => size(s, n)), [10, 20, 1]);
});

test("covering: changed pages bring visits back, VACUUM ends them", () => {
  let s = run(init(), { type: "guess", guess: "never" }, HOUR, HOUR, HOUR);
  assert.equal(s.revealed, true);
  assert.deepEqual(visits(s), [27, 14, 14]);
  assert.match(summary(s)!, /27 table pages and the partial one to 14/);
  assert.match(summary(s)!, /changed since the last VACUUM/);
  s = step(s, VACUUM);
  assert.deepEqual([visits(s)[1], visits(s)[2]], [0, 0]);
  assert.ok(visits(s)[0] > 0);
  assert.equal(entries(s, "partial"), openCount(s));
});

test("covering: a column outside the index undoes it", () => {
  const s = run(init(), HOUR, VACUUM, { type: "note", on: true });
  assert.ok(NAMES.every((n) => !covers(s, n)));
  assert.equal(new Set(visits(s)).size, 1);
  assert.ok(visits(s)[2] > 0);
  assert.match(summary(s)!, /none of them/);
});

test("covering: the partial index stays small and is written half as often", () => {
  let s = init();
  for (let i = 0; i < 20; i++) s = step(s, HOUR);
  assert.equal(s.hours, MAX_HOURS);
  assert.deepEqual(s.written, { plain: 96, covering: 96, partial: 48 });
  assert.equal(openCount(s), 24);
  assert.deepEqual([size(s, "covering"), size(s, "partial")], [25, 3]);
  assert.equal(indexPages(s, "partial"), 3);
  s = step(s, VACUUM);
  assert.equal(size(s, "partial"), 1);
  assert.equal(s.all, 400 + 48); // paid rows stay, old versions go
});

test("covering: the starting state is not changed, the guess locks, reset", () => {
  const s = init(), next = step(s, HOUR);
  assert.ok(s.visible.every(Boolean));
  assert.ok(s.open.every((e) => e.live));
  assert.equal(step(next, { type: "guess", guess: "every" }).guess, null);
  assert.equal(step(next, { type: "index", index: "partial" }).index, "partial");
  assert.equal(summary(s), null);
  assert.deepEqual(step(next, { type: "reset" }), init());
});
