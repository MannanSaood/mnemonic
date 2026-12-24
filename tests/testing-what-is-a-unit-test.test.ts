import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CASES, EVENTS, OWN_TEST, PREDICT_ANSWER, PRESETS, board, expectedCalls, feeSchedule, init, predictRevealed, run, solved, step,
  type Action, type Setup, type State,
} from "../src/playgrounds/testing-what-is-a-unit-test/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const setup = (id: string) => PRESETS.find((p) => p.id === id)!.setup;
const ev = (event: (typeof EVENTS)[number]): Action => ({ type: "event", event });

test("unit test: every setup is green on today's code", () => {
  for (const fees of ["real", "double"] as const) for (const reserve of ["real", "double"] as const)
    for (const bank of ["real", "double"] as const) for (const store of ["own", "shared"] as const)
      assert.equal(run({ fees, reserve, bank, store }, null).red, 0);
});

test("unit test: the amounts told to the mocks match the real rules", () => {
  const f = feeSchedule();
  for (const c of CASES) {
    assert.deepEqual(c.payments.map(f.fee), c.fees);
    assert.equal(c.payments.reduce((a, b) => a + b, 0) - f.total(c.payments), c.net);
    assert.equal(c.net - c.hold, c.paid);
  }
});

test("unit test: scenario 1, the refactoring breaks three tests with class walls and none with test walls", () => {
  const a = run(setup("classes"), "refactor");
  assert.equal(a.red, 3);
  assert.ok(a.tests.filter((t) => !t.ok).every((t) => /unexpected call total/.test(t.why)));
  assert.equal(run(setup("tests"), "refactor").red, 0);
  let s = play(init(), { type: "predict", value: "both" }, ev("refactor"));
  assert.equal(predictRevealed(s), false);
  s = play(s, { type: "preset", setup: setup("tests") }, ev("refactor"));
  assert.ok(predictRevealed(s));
  assert.equal(PREDICT_ANSWER, "classes");
});

test("unit test: scenario 2, class walls point at one test, test walls turn three red", () => {
  const a = run(setup("classes"), "bug");
  assert.deepEqual(a.tests.filter((t) => !t.ok).map((t) => t.name), [OWN_TEST]);
  assert.equal(run(setup("tests"), "bug").red, 3);
});

test("unit test: scenario 3, order matters only with a shared table", () => {
  const n = run(setup("none"), "order");
  assert.equal(n.red, 1);
  assert.equal(n.tests.find((t) => !t.ok)!.name, CASES[0].name);
  assert.ok(n.sent > 0);
  assert.equal(run(setup("classes"), "order").red, 0);
  assert.equal(run(setup("tests"), "order").red, 0);
});

test("unit test: only one setup solves the challenge", () => {
  const winners: Setup[] = [];
  for (const fees of ["real", "double"] as const) for (const reserve of ["real", "double"] as const)
    for (const bank of ["real", "double"] as const) for (const store of ["own", "shared"] as const) {
      const s = { fees, reserve, bank, store };
      if (solved(play(init(), { type: "preset", setup: s }, ...EVENTS.map(ev)))) winners.push(s);
    }
  assert.ok(winners.every((w) => w.fees === "real" && w.store === "own" && w.bank === "double"));
  assert.ok(winners.some((w) => w.reserve === "real"));
});

test("unit test: the board keeps one row per setup and reset clears it", () => {
  const s = play(init(), ev("refactor"), ev("refactor"), ev("bug"), { type: "set", part: "reserve", value: "real" }, ev("bug"));
  assert.equal(board(s).length, 2);
  assert.equal(board(s)[0].red.order, null);
  assert.equal(expectedCalls(setup("classes")), 7);
  assert.equal(expectedCalls(setup("tests")), 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
