import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUG_COUNT, REFACTOR_COUNT, SMOKE_ONLY, START, TESTS, WEEKS, CHANGES, PREDICT_ANSWER,
  canEdit, challenges, coverage, guessScore, init, ledger, predictRevealed, quote, roundCents, runTest, step,
  type Action, type State, type TestId,
} from "../src/playgrounds/goal-of-testing/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const withSuite = (suite: TestId[]) => run(init(), { type: "preset", suite }, { type: "playAll" });
const last = (s: State) => s.history[s.history.length - 1];
const BETTER: TestId[] = ["t4", "t5", "n1", "n2", "n3"];

test("goal: the pricing code gives the amounts the tests and the lesson quote", () => {
  const big = { lines: [{ sku: "SEAT", unitCents: 5000, qty: 10 }, { sku: "PLAN-PRO", unitCents: 25000, qty: 1 }], couponCents: 2000, region: "east" as const };
  assert.deepEqual(
    (({ subtotal, discount, coupon, tax, total }) => ({ subtotal, discount, coupon, tax, total }))(quote(big)),
    { subtotal: 75000, discount: 7500, coupon: 2000, tax: 5404, total: 70904 },
  );
  assert.equal(roundCents(5403.75), 5404);
  assert.equal(roundCents(5403.75, "c6"), 5403);
  assert.equal(quote({ lines: [{ sku: "X", unitCents: 3000, qty: 1 }], couponCents: 5000, region: "west" }, "c5").total, -2000);
});

test("goal: every test passes on today's code", () => {
  for (const t of TESTS) assert.equal(t.run(null), null, t.id);
});

test("goal: the starting suite covers 92% of lines, above a 90% gate; the smoke test alone covers the same", () => {
  assert.equal(coverage(START).line, 92);
  assert.equal(coverage(SMOKE_ONLY).line, 92, "one test that asserts nothing reaches the same number");
  assert.equal(coverage(START).branch, 67);
  assert.equal(coverage(SMOKE_ONLY).branch, 50);
});

test("goal: seven weeks with the starting suite: 2 of 4 bugs caught, 3 of 3 refactorings raise false alarms", () => {
  assert.equal(BUG_COUNT, 4);
  assert.equal(REFACTOR_COUNT, 3);
  const s = withSuite(START);
  const r = last(s);
  assert.equal(r.caught, 2);
  assert.equal(r.escaped, 2);
  assert.equal(r.falseAlarms, 3);
  assert.equal(r.testFixes, 4);
  assert.equal(r.minutes, 80);
  assert.equal(r.line, 92);
  assert.deepEqual(s.log.filter((w) => w.outcome === "escaped").map((w) => w.change), ["c1", "c5"]);
  assert.ok(predictRevealed(s));
  assert.equal(PREDICT_ANSWER, "two");
});

test("goal: the bugs that escape run through covered lines", () => {
  const cov = coverage(START);
  for (const c of ["c1", "c5"] as const) {
    assert.ok(CHANGES[c].stmts.every((st) => cov.stmts.has(st)), `${c} sits on covered lines`);
    assert.equal(runTest("t1", c).red, false);
    assert.match(runTest("t1", c).reason, /checked nothing/);
  }
});

test("goal: the smoke test alone catches nothing and never raises an alarm", () => {
  const r = last(withSuite(SMOKE_ONLY));
  assert.deepEqual([r.line, r.caught, r.escaped, r.falseAlarms], [92, 0, 4, 0]);
});

test("goal: a better suite at the same coverage catches all four bugs with no false alarms", () => {
  const s = withSuite(BETTER);
  const r = last(s);
  assert.equal(r.line, coverage(START).line);
  assert.deepEqual([r.caught, r.escaped, r.falseAlarms, r.minutes], [4, 0, 0, 0]);
  assert.ok(challenges(s).find((c) => c.id === "better")!.done);
});

test("goal: the private-helper test catches a bug but costs a false alarm; its replacement does not", () => {
  const s = withSuite(START);
  assert.deepEqual(ledger(s.log, "t6"), { caught: 1, alarms: 1, minutes: 20 });
  assert.deepEqual(ledger(s.log, "t3"), { caught: 0, alarms: 2, minutes: 40 });
  const b = withSuite([...START, "n3"]);
  assert.deepEqual(ledger(b.log, "n3"), { caught: 1, alarms: 0, minutes: 0 });
});

test("goal: the tax-exempt test raises coverage to 100% and catches nothing new", () => {
  const s = withSuite([...BETTER, "n4"]);
  const r = last(s);
  assert.equal(r.line, 100);
  assert.equal(r.branch, 100);
  assert.equal(ledger(s.log, "n4").caught, 0);
  assert.equal(r.caught, 4);
});

test("goal: guesses are scored, the suite locks mid-run, restart and reset work", () => {
  let s = run(init(), { type: "guess", value: "red" }, { type: "play" });
  assert.equal(s.week, 1);
  assert.equal(s.log[0].red, false, "week 1 bug escapes the starting suite");
  assert.deepEqual(guessScore(s), { made: 1, right: 0 });
  s = run(s, { type: "guess", value: "red" }, { type: "play" });
  assert.deepEqual(guessScore(s), { made: 2, right: 1 });
  assert.equal(canEdit(s), false);
  assert.deepEqual(run(s, { type: "toggle", test: "t1" }).suite, s.suite, "editing is locked mid-run");
  s = run(s, { type: "restart" });
  assert.equal(s.week, 0);
  s = run(s, { type: "toggle", test: "t1" });
  assert.ok(!s.suite.includes("t1"));
  s = run(s, { type: "playAll" });
  assert.equal(s.week, WEEKS.length);
  s = run(s, { type: "toggle", test: "n1" });
  assert.equal(s.week, 0, "editing after a run starts a new one");
  assert.equal(s.history.length, 1);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
