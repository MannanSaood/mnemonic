import test from "node:test";
import assert from "node:assert/strict";
import { EXAMPLES, PAYMENTS, PREDICT_ANSWER, RULES, challenges, codeLines, failing, fee, init, rightFee, step, styleOf, takeaway, type Action, type Rule, type State } from "../src/playgrounds/testing-tdd-implementation-strategies/model.ts";

const go = (st: State, ...as: Action[]): State => as.reduce(step, st);
const A = (type: "fake" | "rule" | "all" | "next" | "back" | "ship"): Action => ({ type });
const look = (rule: Rule): Action => ({ type: "look", rule });
/** One rule at a time, fixing the single suspect when the bar surprises. */
const oneByOne = (st: State): State => {
  for (let i = 0; i < 4; i++) {
    st = step(st, A("rule"));
    if (st.phase === "surprise") { assert.equal(st.suspects.length, 1); st = step(st, look(st.suspects[0])); }
    st = step(st, A(i < 3 ? "next" : "ship"));
  }
  return st;
};

test("the right code gives the fee by hand", () => {
  for (const e of EXAMPLES) assert.equal(rightFee(e.cents), e.want);
  assert.deepEqual(PAYMENTS.map(rightFee), [116, 30, 2897, 4000, 79]);
});

test("each example needs its own rule, and shows a slip in that rule", () => {
  EXAMPLES.forEach((e, i) => {
    const before = RULES.slice(0, i);
    assert.notEqual(fee({ rules: before, slips: [], fakes: [] }, e.cents), e.want);
    assert.equal(fee({ rules: [...before, e.rule], slips: [], fakes: [] }, e.cents), e.want);
    assert.notEqual(fee({ rules: [...before, e.rule], slips: [e.rule], fakes: [] }, e.cents), e.want);
  });
});

test("scenario 1: a constant is green for one example and red for the second", () => {
  let st = go(init(), { type: "predict", value: "green" }, A("fake"));
  assert.equal(st.phase, "green"); assert.equal(PREDICT_ANSWER, "green");
  st = step(st, A("next"));
  assert.equal(st.phase, "red"); assert.equal(failing(st).length, 1);
});

test("scenario 2: four constants are green, and every real payment is wrong", () => {
  const st = go(init(), A("fake"), A("next"), A("fake"), A("next"), A("fake"), A("next"), A("fake"), A("ship"));
  assert.equal(st.history[0].wrong, 5); assert.equal(styleOf(st.history[0]), "Constants left in");
  assert.ok(challenges(st)[2].done); assert.match(takeaway(st.history)!, /5 of 5/);
});

test("scenario 3: new to the rule, everything at once leaves four suspects", () => {
  let st = go(init(), A("all"));
  assert.equal(st.phase, "surprise"); assert.equal(st.suspects.length, 4);
  st = step(st, look("rate")); assert.equal(st.suspects.length, 3); assert.equal(st.phase, "surprise");
  st = step(st, look("round")); assert.equal(st.phase, "surprise");
  st = go(st, look("cap"), A("ship"));
  assert.equal(st.history[0].wrong, 0); assert.equal(st.history[0].looks, 3); assert.equal(st.history[0].most, 4);
  st = oneByOne(step(st, { type: "again", known: "new" }));
  assert.equal(st.history[1].most, 1); assert.equal(st.history[1].surprises, 2); assert.equal(st.history[1].looks, 2);
  assert.ok(challenges(st)[0].done); assert.match(takeaway(st.history)!, /left 4 lines.*more than one/);
});

test("scenario 4: knowing the rule well, two runs are enough and small steps take eight", () => {
  const well = step(init(), { type: "again", known: "well" });
  const big = go(well, A("all"), A("ship"));
  assert.equal(big.history[0].runs, 2); assert.equal(big.history[0].surprises, 0); assert.ok(challenges(big)[1].done);
  assert.equal(oneByOne(well).history[0].runs, 8);
});

test("going back returns to the last safe place", () => {
  let st = go(init(), A("all"), A("back"));
  assert.equal(st.phase, "red"); assert.equal(st.tests, 1); assert.deepEqual(st.code.rules, []);
  st = go(init(), A("rule"), A("next"), A("fake"), A("rule"));
  assert.equal(st.phase, "surprise");
  st = step(st, A("back")); assert.equal(st.phase, "green"); assert.deepEqual(st.code.fakes, [1]);
});

test("every attempt has two slips, in other lines, and each can be finished", () => {
  let st = init(); const seen = new Set<string>();
  for (let i = 0; i < 3; i++) { seen.add(st.code.slips.join()); assert.equal(st.code.slips.length, 2); st = step(oneByOne(st), { type: "again", known: "new" }); }
  assert.equal(seen.size, 3);
});

test("code is shown in four languages with one line per rule", () => {
  const st = go(init(), A("all"));
  for (const l of ["go", "python", "typescript", "rust"] as const) {
    assert.deepEqual(codeLines(st.code, l).filter((x) => x.rule).map((x) => x.rule), RULES);
    assert.match(codeLines(go(init(), A("fake")).code, l).map((x) => x.text).join("\n"), /290/);
  }
  assert.deepEqual(step(st, { type: "reset" }), init());
  assert.equal(step(st, A("next")), st);
});
