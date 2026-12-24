import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BEHAVIOURS, DEFAULT_BUGS, MODES, PREDICT_ANSWER, canRunCi, comparable, init, isRed, pending, predictRevealed, runSuite, step,
  type Action, type Behaviour, type Mode, type State,
} from "../src/playgrounds/testing-anatomy-of-a-test/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const results = (m: Mode, bugs: Behaviour[]) => runSuite(m, bugs).map((l) => l.result);
const finish = (m: Mode, s = init()) => run(s, { type: "mode", mode: m }, { type: "finish" });
const last = (s: State) => s.history[s.history.length - 1];

test("anatomy: every suite is green when nothing is broken", () => {
  for (const m of MODES) assert.deepEqual(results(m, []), ["pass", "pass", "pass", "pass"], m);
});

test("anatomy: every suite catches every single bug", () => {
  for (const m of MODES) for (const b of BEHAVIOURS) assert.ok(runSuite(m, [b]).some((l) => l.behaviour === b && isRed(l)), `${m} ${b}`);
});

test("anatomy: the long test stops at the first failure and hides the rest", () => {
  assert.deepEqual(results("long", DEFAULT_BUGS), ["fail", "not-run", "not-run", "not-run"]);
});

test("anatomy: focused tests go red for exactly the broken behaviours, for every set of bugs", () => {
  for (let k = 0; k < 16; k++) {
    const bugs = BEHAVIOURS.filter((_, i) => (k >> i) & 1);
    assert.deepEqual(runSuite("focused", bugs).filter(isRed).map((l) => l.behaviour), bugs);
  }
});

test("anatomy: scenario 1, three bugs take the long test four CI runs", () => {
  let s = run(init(), { type: "predict", value: "2" }, { type: "ci" });
  assert.equal(pending(s).length, 1);
  assert.equal(canRunCi(s), false);
  assert.equal(step(s, { type: "ci" }), s, "open the failure first");
  s = run(s, { type: "open", behaviour: "due" }, { type: "ci" }, { type: "open", behaviour: "part" }, { type: "ci" }, { type: "open", behaviour: "refund" }, { type: "ci" });
  assert.equal(s.green, true);
  assert.deepEqual(last(s), { mode: "long", shipped: 3, ciRuns: 4, wasted: 0, hiddenFirst: 2, minutes: 32 });
  assert.equal(String(last(s).ciRuns), PREDICT_ANSWER);
  assert.ok(predictRevealed(s));
});

test("anatomy: scenario 2, the four tests need two runs", () => {
  const s = finish("focused");
  assert.deepEqual(last(s), { mode: "focused", shipped: 3, ciRuns: 2, wasted: 0, hiddenFirst: 0, minutes: 16 });
});

test("anatomy: scenario 3, carrying on after a failure sends you to two wrong places", () => {
  const first = run(init(), { type: "mode", mode: "soft" }, { type: "ci" });
  assert.deepEqual(first.report!.map((l) => l.result), ["fail", "fail", "fail", "error"]);
  assert.equal(first.report![2].message, "status open with $1.00 left, want paid");
  assert.equal(first.report![3].message, "cannot refund an open invoice");
  assert.deepEqual(last(finish("soft")), { mode: "soft", shipped: 3, ciRuns: 3, wasted: 2, hiddenFirst: 0, minutes: 44 });
});

test("anatomy: every set of bugs ends green, and focused never needs more than two runs", () => {
  for (const m of MODES) for (let k = 0; k < 16; k++) {
    let s = run(init(), { type: "mode", mode: m });
    for (const b of BEHAVIOURS) if (s.planted.includes(b) !== Boolean((k >> BEHAVIOURS.indexOf(b)) & 1)) s = step(s, { type: "bug", behaviour: b });
    const n = s.planted.length;
    s = step(s, { type: "finish" });
    assert.equal(s.green, true);
    assert.equal(s.open.length, 0);
    if (m === "focused") assert.ok(last(s).ciRuns <= 2);
    if (m === "long") assert.equal(last(s).ciRuns, n + 1);
  }
});

test("anatomy: the comparison only uses runs with the same number of bugs, and reset clears it", () => {
  let s = finish("focused", finish("long"));
  assert.deepEqual(comparable(s).map((r) => r.mode), ["long", "focused"]);
  s = run(s, { type: "bug", behaviour: "due" }, { type: "finish" });
  assert.deepEqual(comparable(s).map((r) => [r.mode, r.shipped]), [["focused", 2]]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
