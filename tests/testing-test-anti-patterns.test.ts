import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BREAKS, HARMLESS, PREDICT_ANSWER, TESTS, build, init, invoice, isBreak, revealed, runSuite, runTest, score, step, takeaway,
  type Action, type EditId, type Fixed, type State,
} from "../src/playgrounds/testing-test-anti-patterns/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const edits = (ids: EditId[]): Action[] => ids.map((edit) => ({ type: "edit", edit }));
const none: Fixed = init().fixed;
const all: Fixed = { copy: true, private: true, flag: true, partial: true };
const reds = (f: Fixed, e: EditId) => runSuite(f, e).filter((r) => r.red).map((r) => r.id);

test("anti-patterns: every test passes on the right code, repaired or not", () => {
  for (const f of [none, all]) for (const r of runSuite(f, null)) assert.equal(r.red, false, r.id);
});

test("anti-patterns: scenario 1, a wrong tax rate passes all four, and the copied expectation moves with it", () => {
  assert.deepEqual(reds(none, "rate"), []);
  assert.equal(runTest("copy", false, null).want, "$324.00");
  assert.deepEqual(runTest("copy", false, "rate"), { want: "$275.40", got: "$275.40", red: false });
  const s = play(init(), { type: "predict", value: "0" }, ...edits(["rate"]));
  assert.ok(revealed(s));
  assert.equal(s.predict, PREDICT_ANSWER);
  assert.deepEqual(invoice("rate"), { who: "120 units at $2.50", right: "$324.00", billed: "$275.40" });
});

test("anti-patterns: scenario 2, five of six bugs go unnoticed and two of three harmless edits go red", () => {
  assert.deepEqual(BREAKS.map((b) => reds(none, b)), [[], ["private", "partial"], [], [], [], []]);
  assert.deepEqual(HARMLESS.map((h) => reds(none, h)), [["private"], ["partial"], []]);
  const s = play(init(), ...edits([...BREAKS, ...HARMLESS]));
  assert.deepEqual(score(s), { breaks: 6, unnoticed: 5, harmless: 3, alarms: 2, repaired: 0 });
  assert.match(takeaway(s), /upside down/);
});

test("anti-patterns: scenario 3, the repaired suite notices every bug and no harmless edit", () => {
  const s = play(init(), ...edits([...BREAKS, ...HARMLESS]), ...TESTS.map((t): Action => ({ type: "repair", test: t })));
  assert.deepEqual(score(s), { breaks: 6, unnoticed: 0, harmless: 3, alarms: 0, repaired: 4 });
  assert.match(takeaway(s), /outside the code/);
  assert.deepEqual(reds(all, "from"), ["private"]);
  assert.deepEqual(reds(all, "round"), ["partial"]);
  assert.deepEqual(reds(all, "exempt"), ["flag"]);
});

test("anti-patterns: harmless edits never change an invoice, and breaking edits always change the one shown", () => {
  const registry = { exists: () => true, isValid: () => false };
  for (const h of HARMLESS) for (let qty = 1; qty <= 200; qty += 7) for (const unit of [1, 99, 250, 1003])
    assert.equal(build(h).invoiceTotal({ qty, unit }, "production", registry), build(null).invoiceTotal({ qty, unit }, "production", registry));
  for (const b of BREAKS) assert.notEqual(invoice(b).right, invoice(b).billed, b);
  assert.ok(BREAKS.every(isBreak) && !HARMLESS.some(isBreak));
});

test("anti-patterns: clicking an edit again undoes it, repairs can be taken back, reset starts over", () => {
  const s = play(init(), ...edits(["rate", "rate"]));
  assert.equal(s.active, null);
  assert.deepEqual(s.tried, ["rate"]);
  assert.equal(play(init(), { type: "repair", test: "copy" }, { type: "repair", test: "copy" }).fixed.copy, false);
  assert.deepEqual(play(s, { type: "reset" }), init());
  assert.match(takeaway(s), /8 edits left/);
});
