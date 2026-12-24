import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEPS, actual, broken, init, planned, step, total,
  type Action, type Dep, type Plan, type State,
} from "../src/playgrounds/system-design-resilience-patterns/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const flip = (dep: Dep): Action => ({ type: "switch", dep });
const plan = (dep: Dep, p: Plan): Action => ({ type: "plan", dep, plan: p });
const fix = (dep: Dep): Action => ({ type: "fix", dep });
const written: Dep[] = ["price", "delivery", "points", "suggestions"];

test("resilience: two of the four written fallbacks work (the predict answer)", () => {
  let s = init();
  assert.deepEqual(DEPS.filter((d) => d.written).map((d) => d.id), written);
  for (const d of written) { assert.equal(s.revealed, false); s = run(s, flip(d)); }
  assert.ok(s.revealed);
  assert.deepEqual(written.filter((d) => actual(s, d).page), ["points", "suggestions"]);
  assert.ok(written.every((d) => planned(s, d).page), "on paper all four work");
});

test("resilience: a broken fallback can be repaired only after a test has shown it", () => {
  assert.deepEqual(run(init(), fix("price")), init());
  const s = run(init(), flip("price"), fix("price"));
  assert.equal(broken(s, "price"), false);
  assert.equal(s.tested.includes("price"), false, "it has to be tested again");
  assert.equal(actual(run(s, flip("price")), "price").lost, 2);
});

test("resilience: a new plan is an untested plan", () => {
  const s = run(init(), flip("stock"), plan("stock", "copy"));
  assert.equal(s.off, null);
  assert.equal(s.tested.includes("stock"), false);
  assert.deepEqual([actual(s, "stock").lost, actual(s, "stock").wrong], [0, 3]);
});

test("resilience: for payment, every page that carries on ships unpaid goods", () => {
  for (const p of ["copy", "omit"] as const) assert.equal(actual(run(init(), plan("payment", p)), "payment").wrong, 100);
  assert.equal(actual(init(), "payment").wrong, 0);
});

test("resilience: as found it loses 401 orders, on paper 207, and decided and repaired 107", () => {
  assert.deepEqual(total(init()), { lost: 401, wrong: 0 });
  assert.equal(total(init(), planned).lost, 207);
  const s = run(init(), flip("price"), fix("price"), flip("delivery"), fix("delivery"), plan("stock", "copy"));
  assert.deepEqual(total(s), { lost: 107, wrong: 3 });
});

test("resilience: a switch goes back on, predictions lock, reset restores the start", () => {
  assert.equal(run(init(), flip("points"), flip("points")).off, null);
  const s = run(init(), { type: "predict", value: "4" }, ...written.map(flip), { type: "predict", value: "2" });
  assert.equal(s.prediction, "4");
  assert.ok(run(s, flip("payment")).revealed);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
