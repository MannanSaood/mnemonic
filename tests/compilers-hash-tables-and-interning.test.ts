import { test } from "node:test";
import assert from "node:assert/strict";
import { addresses, allFound, init, render, step, type Action, type Setup, type Sid, type State } from "../src/playgrounds/compilers-hash-tables-and-interning/model.ts";

const none = { col: false, use1: false, use2: false, built: false }, all = { col: true, use1: true, use2: true, built: true };
const setup = (s: Partial<Setup>): Setup => ({ interned: none, compare: "text", once: false, rows: 10000, ...s });
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const ids: Sid[] = ["col", "use1", "use2", "built"];

test("interning: equal text has four addresses, and one after the table", () => {
  assert.equal(new Set(Object.values(addresses(none))).size, 4);
  assert.equal(new Set(Object.values(addresses(all))).size, 1);
});

test("interning: by address a lookup works only when both strings are interned", () => {
  assert.deepEqual(render(setup({ compare: "address" })).found, { use1: false, use2: false, built: false });
  assert.deepEqual(render(setup({ compare: "address", interned: { ...all, built: false } })).found, { use1: true, use2: true, built: false });
  assert.deepEqual(render(setup({ compare: "address", interned: { ...all, col: false } })).found, { use1: false, use2: false, built: false });
  assert.ok(allFound(render(setup({}))));
});

test("interning: letters read for 10,000 rows", () => {
  assert.equal(render(setup({})).letters, 270000);
  assert.equal(render(setup({ compare: "address", interned: all })).letters, 180045);
  assert.equal(render(setup({ compare: "address", interned: all, once: true })).letters, 63);
});

test("interning: it loses for one row", () => {
  assert.equal(render(setup({ rows: 1 })).letters, 27);
  assert.equal(render(setup({ rows: 1, compare: "address", interned: all })).letters, 63);
});

test("interning: guided scenarios reach their goals", () => {
  let s = play(init(), { type: "compare", compare: "address" }, { type: "render" });
  assert.equal(s.goals.miss, true);
  s = play(s, ...ids.map((id): Action => ({ type: "intern", id })), { type: "render" });
  assert.equal(s.goals.all, true);
  s = play(s, { type: "rows", rows: 10000 }, { type: "render" });
  assert.equal(s.goals.cheap, false);
  s = play(s, { type: "once" }, { type: "render" });
  assert.equal(s.goals.cheap, true);
  assert.equal(s.best, 63);
  s = play(s, { type: "rows", rows: 1 }, { type: "render" });
  assert.equal(s.goals.loss, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
