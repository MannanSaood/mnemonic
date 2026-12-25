import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNTS, CHANGED, LINES, compare, found, init, isChanged, measure, step,
  type Action, type Setup, type State,
} from "../src/playgrounds/computer-architecture-cache-misses-writes-and-amat/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const base: Setup = { code: "always", policy: "back", changed: 0, together: false };

test("second trip: storing unchanged values copies every line back", () => {
  const r = measure(base);
  assert.deepEqual([r.fetches, r.backs, r.stores], [16, 16, 64]);
  assert.equal(r.average, 54);
});

test("second trip: reading, or checking first with no change, copies nothing back", () => {
  for (const code of ["read", "check"] as const) {
    const r = measure({ ...base, code });
    assert.deepEqual([r.fetches, r.backs], [16, 0]);
    assert.equal(r.average, 29);
  }
});

test("second trip: the changed count is exact in both layouts", () => {
  for (const changed of CHANGED) for (const together of [true, false]) {
    let n = 0;
    for (let i = 0; i < ACCOUNTS; i++) if (isChanged({ changed, together }, i)) n++;
    assert.equal(n, changed);
  }
});

test("second trip: 16 spread changes dirty all lines, 16 packed ones dirty 4", () => {
  assert.equal(measure({ ...base, code: "check", changed: 16 }).backs, LINES);
  assert.equal(measure({ ...base, code: "check", changed: 16, together: true }).backs, 4);
  assert.equal(measure({ ...base, code: "check", changed: 4 }).backs, 4);
});

test("second trip: write-through sends every store", () => {
  assert.equal(measure({ ...base, policy: "through" }).backs, 64);
  assert.equal(measure({ ...base, policy: "through", code: "check", changed: 1 }).backs, 1);
});

test("second trip: stepping by hand gives the same result as running", () => {
  let s = init();
  for (let i = 0; i < ACCOUNTS; i++) s = step(s, { type: "next" });
  assert.deepEqual(s.runs, step(init(), { type: "run" }).runs);
  assert.ok(s.lines.every((l) => l === "written"));
});

test("second trip: guided scenarios and the final comparison", () => {
  let s = play(init(), { type: "predict", value: "lines" }, { type: "run" });
  assert.equal(compare(s), null);
  s = play(s, { type: "code", value: "check" }, { type: "run" });
  assert.ok(found(s).saved);
  assert.equal(compare(s)?.always.average, 54);
  assert.equal(compare(s)?.check.average, 29);
  s = play(s, { type: "changed", value: 16 }, { type: "run" });
  assert.ok(found(s).useless);
  s = play(s, { type: "together", value: true }, { type: "run" });
  assert.ok(found(s).packed);
  s = play(s, { type: "policy", value: "through" }, { type: "code", value: "always" }, { type: "run" });
  assert.ok(found(s).through);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
