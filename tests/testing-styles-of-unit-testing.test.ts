import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUGS, PREDICT_ANSWER, REFACTORS, STYLES, init, predictRevealed, runAll, runSuite, score, step, takeaway,
  type Action, type ChangeId, type State, type Tuning,
} from "../src/playgrounds/testing-styles-of-unit-testing/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const apply = (c: ChangeId): Action => ({ type: "apply", change: c });
const loose: Tuning = { value: false, state: false, calls: false };
const tuned: Tuning = { value: true, state: true, calls: true };
const reds = (c: ChangeId, t: Tuning) => runAll(c, t).filter((r) => r.red).map((r) => r.style);

test("test styles: every suite is green on today's code, with and without tuning", () => {
  for (const t of [loose, tuned]) for (const r of runAll(null, t)) assert.equal(r.red, false);
  assert.equal(runSuite("value", null, tuned).checks[0].want, "A $5.00, B $7.00; card $0.00");
  assert.equal(runSuite("calls", null, tuned).checks[1].want, "charge($5.00)");
});

test("test styles: scenario 1, five harmless changes give 0, 1 and 3 false alarms", () => {
  assert.deepEqual(REFACTORS.map((r) => reds(r, loose)), [["calls"], ["calls"], ["calls"], ["state"], []]);
  const s = play(init(), { type: "predict", value: "calls" }, ...REFACTORS.map(apply));
  assert.deepEqual(score(s).alarms, { value: 0, state: 1, calls: 3 });
  assert.ok(predictRevealed(s));
  assert.equal(s.predict, PREDICT_ANSWER);
  assert.equal(play(s, { type: "predict", value: "value" }).predict, "calls");
});

test("test styles: scenario 2, the value suite misses four of five bugs because it sees only two totals", () => {
  assert.deepEqual(BUGS.map((b) => reds(b, loose)), [
    ["value", "state", "calls"], ["state", "calls"], ["state", "calls"], ["state", "calls"], ["calls"],
  ]);
  assert.deepEqual(score(play(init(), ...BUGS.map(apply))).missed, { value: 4, state: 1, calls: 0 });
});

test("test styles: scenario 3, tuned suites raise no false alarm and together miss nothing", () => {
  const all = play(init(), ...[...REFACTORS, ...BUGS].map(apply), ...STYLES.map((style): Action => ({ type: "tune", style })));
  const k = score(all);
  assert.deepEqual(k.alarms, { value: 0, state: 0, calls: 0 });
  assert.deepEqual(k.missed, { value: 2, state: 1, calls: 3 });
  assert.equal(k.missedByAll, 0);
  assert.match(takeaway(all), /No false alarms, and every bug/);
});

test("test styles: a returned plan shows order and amounts, never whether they were carried out", () => {
  assert.deepEqual(BUGS.filter((b) => !runSuite("value", b, tuned).red), ["unsaved", "full"]);
});

test("test styles: undo, revert and reset", () => {
  assert.equal(play(init(), apply("batch"), apply("batch")).active, null);
  assert.deepEqual(play(init(), apply("batch"), apply("batch")).tried, ["batch"]);
  assert.equal(play(init(), apply("full"), { type: "revert" }).active, null);
  assert.deepEqual(play(init(), apply("full"), { type: "reset" }), init());
  assert.match(takeaway(play(init(), apply("batch"))), /Keep going/);
});
