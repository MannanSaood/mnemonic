import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHANGES, PRESETS, crossings, describe, init, score, serviceOf, services, step, touched,
  type Action, type State,
} from "../src/playgrounds/system-design-microservice-boundaries/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const preset = (p: "one" | "layers" | "areas"): Action => ({ type: "preset", preset: p });

test("boundaries: cut by layer, one change of twelve needs one release (the predict answer)", () => {
  const s = run(init(), preset("layers"));
  assert.ok(s.revealed);
  assert.deepEqual(score(s.cuts, "last"), { alone: 1, busiest: 11, releases: 32 });
  assert.equal(touched(s.cuts, CHANGES.last[4]).length, 1, "the footer");
});

test("boundaries: cut by business area, eight of twelve", () => {
  assert.deepEqual(score(PRESETS.areas, "last"), { alone: 8, busiest: 6, releases: 16 });
});

test("boundaries: joining Plans and Invoices gives eleven, and the busiest service gets no busier", () => {
  const s = run(init(), preset("areas"), { type: "down", at: 0 });
  assert.equal(services(s.cuts), 3);
  assert.equal(describe(s.cuts), "Your 3 services");
  assert.deepEqual(score(s.cuts, "last"), { alone: 11, busiest: 6, releases: 13 });
});

test("boundaries: one service needs no second release and puts every change in one queue", () => {
  assert.deepEqual(score(PRESETS.one, "last"), { alone: 12, busiest: 12, releases: 12 });
});

test("boundaries: next quarter, the line between Plans and Invoices is crossed once instead of three times", () => {
  assert.deepEqual(crossings("last"), { down: [3, 0, 1], across: [9, 11] });
  assert.deepEqual(crossings("next"), { down: [1, 0, 0], across: [10, 11] });
  assert.equal(score(PRESETS.areas, "next").alone, 11);
  assert.equal(score(PRESETS.layers, "next").alone, 0);
});

test("boundaries: a line in both directions gives a block per crossing", () => {
  const s = run(init(), { type: "down", at: 1 }, { type: "across", at: 0 });
  assert.equal(services(s.cuts), 4);
  assert.deepEqual([[0, 0], [3, 0], [0, 2], [3, 1]].map((c) => serviceOf(s.cuts, [c[0], c[1]])), [0, 1, 2, 3]);
  assert.equal(s.revealed, false, "only the cut by layer answers the prediction");
});

test("boundaries: twelve changes a quarter, predictions lock, picking toggles, reset restores", () => {
  assert.equal(CHANGES.last.length, 12);
  assert.equal(CHANGES.next.length, 12);
  const s = run(init(), { type: "predict", value: "six" }, preset("layers"), { type: "predict", value: "one" }, { type: "pick", change: 3 });
  assert.equal(s.prediction, "six");
  assert.equal(s.picked, 3);
  assert.equal(run(s, { type: "pick", change: 3 }).picked, null);
  assert.equal(run(s, { type: "quarter", quarter: "next" }).picked, null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
