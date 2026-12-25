import { test } from "node:test";
import assert from "node:assert/strict";
import { cells, falseRed, init, outcome, step } from "../src/playgrounds/delivery-and-cloud-flaky-tests/model.ts";

test("300 tests at 1 in 1,000 make about 26 of 100 builds red", () => {
  assert.equal(Math.round(falseRed(300, 0.001) * 100), 26);
  assert.equal(Math.round(outcome(init(), "nothing").noise), 26);
});

test("trying again removes the noise and hides the race", () => {
  const o = outcome(init(), "retry");
  assert.ok(o.noise < 0.01 && o.real < 0.11);
  assert.equal(o.race, "hidden");
  assert.equal(outcome(init(), "nothing").real, 10);
});

test("setting the worst tenth aside removes nine tenths of the noise and their protection", () => {
  const o = outcome(init(), "aside");
  assert.equal(Math.round(o.noise), 3);
  assert.equal(o.unguarded, 30);
  assert.equal(outcome(init(), "repair").unguarded, 0);
});

test("more tests make more noise", () => {
  assert.ok(outcome({ tests: 3000, oneIn: 1000 }, "nothing").noise > 90);
  assert.ok(outcome({ tests: 50, oneIn: 10000 }, "nothing").noise < 1);
});

test("the board has 100 cells with the right counts, and never loops", () => {
  for (const tests of [50, 300, 1000, 3000]) for (const oneIn of [10000, 1000, 200]) {
    const o = outcome({ tests, oneIn }, "nothing"), c = cells(o);
    assert.equal(c.length, 100);
    assert.equal(c.filter((x) => x === "real").length, 10);
    assert.equal(c.filter((x) => x === "noise").length, Math.min(90, Math.round(o.noise)));
  }
});

test("policies are remembered once", () => {
  const s = step(step(init(), { type: "policy", value: "retry" }), { type: "policy", value: "retry" });
  assert.deepEqual(s.tried, ["retry"]);
});
