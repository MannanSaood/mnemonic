import { test } from "node:test";
import assert from "node:assert/strict";
import { EDGE_CASES, LINES, LINE_CASES, SLIPS, TABLE, casesOf, culprits, differs, escaped, fee, get, init, linesRun, pointed, step, type Action, type Slip, type State } from "../src/playgrounds/code-craft-characterization-tests/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);

test("characterization: the old function, quirks included", () => {
  assert.equal(fee(get("monthly/3/1000")), 0);
  assert.equal(fee(get("monthly/4/1000")), 2000);
  assert.equal(fee(get("monthly/10/100")), 500);
  assert.equal(fee(get("annual/10/100")), 250);
  assert.equal(fee(get("monthly/31/1000")), 4000);
  assert.equal(fee(get("monthly/10/0")), 500);
});

test("characterization: one case per line runs every line, stays green and ships three slips", () => {
  let s = go(init(), { type: "example", which: "lines" });
  assert.equal(s.recorded.length, 5);
  assert.equal(linesRun(casesOf(s)), LINES);
  s = go(s, { type: "run" });
  assert.deepEqual(s.red, []);
  s = go(s, { type: "ship" });
  assert.equal(escaped(s).length, TABLE.filter((c) => differs(c, SLIPS)).length);
  assert.equal(escaped(s).length, 26);
  assert.deepEqual(s.fixed, []);
});

test("characterization: cases at the limits point at all three slips, and nothing escapes", () => {
  let s = go(init(), { type: "example", which: "edges" }, { type: "run" });
  assert.deepEqual(pointed(s), SLIPS);
  for (const slip of SLIPS) {
    s = go(s, { type: "restore", slip }, { type: "run" });
    assert.ok(!s.slips.includes(slip));
  }
  assert.deepEqual(s.red, []);
  s = go(s, { type: "ship" });
  assert.equal(escaped(s).length, 0);
});

test("characterization: day 3 alone catches the grace slip only", () => {
  const s = go(init(), { type: "record", key: "monthly/3/1000" }, { type: "run" });
  assert.deepEqual(pointed(s), ["grace"]);
  assert.equal(go(s, { type: "restore", slip: "zero" }), s);
  const t = go(s, { type: "restore", slip: "grace" }, { type: "run" }, { type: "ship" });
  assert.deepEqual(t.slips, ["minimum", "zero"]);
  assert.ok(escaped(t).length > 0);
});

test("characterization: every change in the table has a cause, for every set of slips", () => {
  for (let m = 1; m < 8; m++) {
    const set = SLIPS.filter((_, i) => m & (1 << i)) as Slip[];
    for (const c of TABLE) if (differs(c, set)) assert.ok(culprits(c, set).length > 0, `${JSON.stringify(c)} ${set}`);
  }
});

test("characterization: shipping needs a run on the current code, and tapping twice removes a case", () => {
  const s = go(init(), { type: "record", key: "monthly/10/1000" });
  assert.equal(go(s, { type: "ship" }), s);
  assert.deepEqual(go(s, { type: "record", key: "monthly/10/1000" }).recorded, []);
  assert.equal(go(s, { type: "run" }, { type: "record", key: "annual/10/100" }).red, null);
  assert.equal(go(init(), { type: "run" }).red, null);
  assert.deepEqual(go(s, { type: "run" }, { type: "ship" }, { type: "reset" }), init());
});

test("characterization: the example cases exist", () => {
  for (const k of [...LINE_CASES, ...EDGE_CASES]) assert.ok(get(k), k);
});
