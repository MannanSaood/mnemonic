import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUGS, CONNECTION, COUNT, JOURNEYS, PREDICT_ANSWER, PRESETS, RULE_CASES, best, catchers, init, optimum, over, predictRevealed, reach, seconds, ship, step, whyEscaped,
  type Action, type Mix, type State,
} from "../src/playgrounds/testing-integration-tests-and-the-pyramid/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const mix = (unit: number, integration: number, e2e: number): Mix => ({ unit, integration, e2e });
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.mix;

test("pyramid: 22 bugs, 12 in rules, 8 in wiring, 2 in the product", () => {
  assert.deepEqual(COUNT, { rule: 12, wiring: 8, journey: 2 });
  assert.equal(BUGS.length, 22);
  assert.ok(BUGS.every((b) => b.kind !== "rule" || b.case! < RULE_CASES));
});

test("pyramid: no number of unit tests catches a wiring or product bug", () => {
  for (let u = 0; u <= 300; u += 10) for (const b of BUGS) if (b.kind !== "rule") assert.deepEqual(catchers(mix(u, 0, 0), b), []);
  const o = ship(preset("units"), 180);
  assert.deepEqual(o.escapedBy, { rule: 0, wiring: 8, journey: 2 });
  assert.equal(o.seconds, 30);
  assert.equal(PREDICT_ANSWER, "none");
});

test("pyramid: scenario 1, unit tests only, then the prediction is revealed", () => {
  const s = run(init(), { type: "predict", value: "most" }, { type: "ship" });
  assert.equal(s.shipped!.escaped.length, 10);
  assert.ok(predictRevealed(s));
  assert.match(whyEscaped(BUGS.find((b) => b.id === "w0")!, s.mix), /mock/);
});

test("pyramid: scenario 2, the hourglass misses the three unusual connection cases", () => {
  const o = ship(preset("hourglass"), 180);
  assert.deepEqual(o.escapedBy, { rule: 0, wiring: 3, journey: 0 });
  assert.equal(o.seconds, 166);
  assert.equal(o.falseRed, 8);
  assert.equal(o.vague, 5);
  // more end-to-end tests and more time do not help
  assert.equal(ship(mix(300, 0, 6), 300).escapedBy.wiring, 3);
});

test("pyramid: scenario 3, a pyramid ships nothing broken in 2 min 30 s", () => {
  let s = run(init(), { type: "ship" }, { type: "preset", mix: mix(60, 8, 2) });
  assert.equal(over(s), false);
  s = run(s, { type: "ship" });
  assert.equal(s.shipped!.escaped.length, 0);
  assert.equal(s.shipped!.seconds, 150);
  assert.equal(best(s), s.history[1]);
  assert.equal(optimum(180).escaped.length, 0);
  assert.deepEqual(optimum(180).mix, mix(60, 8, 2));
});

test("pyramid: scenario 4, with 2 minutes the best mix drops an end-to-end test, not the integration tests", () => {
  assert.deepEqual(optimum(120).mix, mix(60, 8, 1));
  assert.equal(optimum(120).escaped.length, 1);
});

test("pyramid: mostly end-to-end lets rules through", () => {
  const o = ship(preset("cone"), 180);
  assert.deepEqual(o.escapedBy, { rule: 9, wiring: 3, journey: 0 });
  assert.equal(o.seconds, 177);
});

test("pyramid: over budget cannot ship, values are clamped, changing the mix clears the result", () => {
  let s = run(init(), { type: "set", kind: "e2e", value: 99 });
  assert.equal(s.mix.e2e, 6);
  assert.ok(over(s));
  assert.equal(run(s, { type: "ship" }), s);
  s = run(init(), { type: "ship" }, { type: "set", kind: "integration", value: 1 });
  assert.equal(s.shipped, null);
  assert.equal(s.history.length, 1);
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("pyramid: reach counts real connection cases, and presets fit the default budget", () => {
  assert.deepEqual(Object.values(reach(preset("units")).wires).map((w) => w.run), [0, 0, 0, 0]);
  assert.deepEqual(Object.values(reach(mix(60, 8, 2)).wires).map((w) => w.run === w.of), [true, true, true, true]);
  for (const p of PRESETS) assert.ok(seconds(p.mix) <= 180, p.id);
  for (const j of JOURNEYS) for (const w of j.wires) assert.ok(CONNECTION[w]);
});
