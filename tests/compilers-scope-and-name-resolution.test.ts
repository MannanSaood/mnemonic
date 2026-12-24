import { test } from "node:test";
import assert from "node:assert/strict";
import { init, listing, program, resolve, run, step, type Action, type Config, type Gap, type State } from "../src/playgrounds/compilers-scope-and-name-resolution/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());
const cfg = (gap: Gap, typo = false, express = false): Config => ({ gap, typo, express });

test("scope: searching at run time lets a later declaration change an earlier function", () => {
  assert.deepEqual(run(cfg("between"), "search").charges, [102, 110]);
  assert.deepEqual(run(cfg("between"), "settled").charges, [102, 102]);
});

test("scope: every position of the second declaration", () => {
  const both = (g: Gap) => [run(cfg(g), "search").charges, run(cfg(g), "settled").charges];
  assert.deepEqual(both("none"), [[102, 102], [102, 102]]);
  assert.deepEqual(both("first"), [[110, 110], [110, 110]]);
  assert.deepEqual(both("middle"), [[110, 110], [102, 102]]);
  assert.deepEqual(both("last"), [[102, 102], [102, 102]]);
});

test("scope: the walk settles fee by hops, and only the declarations above it count", () => {
  assert.deepEqual(resolve(program(cfg("between"))).bindings["fee-use"], { hops: 2, line: "fee" });
  assert.deepEqual(resolve(program(cfg("first"))).bindings["fee-use"], { hops: 1, line: "extra" });
});

test("scope: a typo is refused before the run, or found after two charges", () => {
  const early = run(cfg("between", true, true), "settled");
  assert.equal(early.error, "unknown name totl");
  assert.deepEqual(early.charges, []);
  const late = run(cfg("between", true, true), "search");
  assert.equal(late.error, "unknown name totl");
  assert.equal(late.charges.length, 2);
  // without an express order nobody notices
  assert.equal(run(cfg("between", true, false), "search").error, null);
  assert.equal(run(cfg("between", true, false), "settled").error, "unknown name totl");
});

test("scope: settled names need no search while running, and an express order works", () => {
  assert.equal(run(cfg("between"), "settled").looked, 0);
  assert.ok(run(cfg("between"), "search").looked > 9);
  assert.deepEqual(run(cfg("between", false, true), "settled").charges, [102, 102, 17]);
});

test("scope: guided scenarios reach their goals, one step at a time or in one go", () => {
  let s = play({ type: "run" });
  assert.equal(s.goals.drift, true);
  let t = init();
  while (!t.finished) t = step(t, { type: "step" });
  assert.deepEqual(t.seen, s.seen);
  assert.equal(step(t, { type: "step" }), t);
  s = step(step(s, { type: "mode", mode: "settled" }), { type: "run" });
  assert.deepEqual(s.seen, { search: [102, 110], settled: [102, 102] });
  s = step(step(s, { type: "place", gap: "first" }), { type: "run" });
  assert.equal(s.goals.same, true);
  assert.equal(s.seen.search, null);
  s = [{ type: "typo" }, { type: "express" }, { type: "run" }].reduce<State>((x, a) => step(x, a as Action), s);
  assert.equal(s.goals.half, false);
  s = step(step(s, { type: "mode", mode: "search" }), { type: "run" });
  assert.equal(s.goals.half, true);
});

test("scope: every moment points at a line of the listing", () => {
  for (const g of ["none", "first", "middle", "between", "last"] as Gap[]) for (const m of ["search", "settled"] as const) {
    const keys = new Set(listing(cfg(g)).map((l) => (l.gap ? "extra" : l.key)));
    for (const x of run(cfg(g, true, true), m).moments) assert.ok(keys.has(x.line), x.line);
  }
});
