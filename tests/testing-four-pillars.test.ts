import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PILLARS, PREDICT_ANSWER, TESTS, accuracy, average, bestRepair, guessDone, init, pct, predictRevealed, ranking, repaired, scoresFor, step, testById, value,
  type Action, type Level, type Pillar, type Scores, type State, type TestId,
} from "../src/playgrounds/testing-four-pillars/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sc = (id: TestId) => scoresFor(testById(id));
const S = (protect: Level, resist: Level, fast: Level, upkeep: Level): Scores => ({ protect, resist, fast, upkeep });
const improve = (...p: Pillar[]): Action[] => p.map((pillar) => ({ type: "improve", pillar }));

test("pillars: the evidence gives the scores the lesson quotes", () => {
  assert.deepEqual(sc("calls"), S(3, 0, 4, 2));
  assert.deepEqual(sc("getter"), S(0, 4, 4, 4));
  assert.deepEqual(sc("rules"), S(3, 4, 4, 4));
  assert.deepEqual(sc("http"), S(4, 4, 2, 3));
  assert.deepEqual(sc("browser"), S(4, 4, 1, 1));
  assert.deepEqual(sc("staging"), S(4, 4, 0, 1));
});

test("pillars: a zero anywhere makes the value zero, whatever the average says", () => {
  for (const p of PILLARS) {
    const s = { ...S(4, 4, 4, 4), [p]: 0 as Level };
    assert.equal(value(s), 0);
    assert.equal(average(s), 3);
  }
  assert.equal(value(S(4, 4, 4, 4)), 100);
  assert.equal(pct(value(sc("browser"))), "6.3%");
  assert.equal(pct(value(sc("http"))), "38%");
  assert.equal(pct(value(sc("rules"))), "75%");
});

test("pillars: scenario 1, score the call-order test, then waste two afternoons, then fix the zero", () => {
  let s = run(init(), ...([["protect", 3], ["resist", 1], ["fast", 4], ["upkeep", 2]] as [Pillar, Level][]).map(([pillar, level]): Action => ({ type: "score", pillar, level })));
  assert.ok(guessDone(s));
  s = run(s, { type: "reveal" });
  assert.deepEqual(accuracy(s), { exact: 3, of: 4 });
  s = run(s, ...improve("protect", "upkeep"));
  assert.deepEqual(repaired(s, "calls"), S(4, 0, 4, 3));
  assert.equal(value(repaired(s, "calls")), 0);
  assert.ok(predictRevealed(s));
  assert.equal(run(s, ...improve("resist")), s, "only two afternoons");
  s = run(s, { type: "undo" }, ...improve("resist", "resist"));
  assert.equal(value(repaired(s, "calls")), 18.75);
  assert.equal(pct(value(repaired(s, "calls"))), "19%");
  assert.deepEqual(bestRepair("calls"), { pillars: [PREDICT_ANSWER, PREDICT_ANSWER], value: 18.75 });
});

test("pillars: scenario 2, the getter test is third by average and worth nothing", () => {
  let s = run(init(), { type: "revealAll" });
  assert.deepEqual(ranking(s).slice(0, 3).map((r) => r.id), ["rules", "http", "getter"]);
  s = run(s, { type: "rank", by: "value" });
  assert.deepEqual(ranking(s).map((r) => r.id), ["rules", "http", "browser", "calls", "getter", "staging"]);
  assert.deepEqual(ranking(s).filter((r) => r.value === 0).map((r) => r.id), ["calls", "getter", "staging"]);
});

test("pillars: scenario 3, for the nightly check only speed helps", () => {
  const base = run(init(), { type: "select", test: "staging" }, { type: "reveal" });
  assert.equal(value(repaired(run(base, ...improve("upkeep", "upkeep")), "staging")), 0);
  assert.ok(value(repaired(run(base, ...improve("fast", "fast")), "staging")) > 0);
  assert.ok(bestRepair("staging").pillars.includes("fast"));
});

test("pillars: for every test with a zero, the best repair raises the zero", () => {
  for (const t of TESTS) {
    const s = scoresFor(t);
    const zero = PILLARS.find((p) => s[p] === 0);
    if (zero) assert.ok(bestRepair(t.id).pillars.includes(zero), t.id);
  }
});

test("pillars: scores lock after the reveal, showing without scoring is not counted, reset clears", () => {
  const s = run(init(), { type: "reveal" });
  assert.deepEqual(accuracy(s), { exact: 0, of: 0 });
  assert.equal(run(s, { type: "score", pillar: "fast", level: 1 }), s);
  assert.equal(run(init(), ...improve("resist")).bench.calls, undefined, "reveal before repairing");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
