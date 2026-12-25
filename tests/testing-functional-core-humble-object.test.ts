import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUDGET_MS, BUGS, CASES, PREDICT_ANSWER, RULES, WORK, badNight, init, passes, planFirst, reading, revealed, step, suite,
  type Action, type LineId, type State,
} from "../src/playgrounds/testing-functional-core-humble-object/model.ts";

const move = (...ids: LineId[]): Action[] => ids.map((line) => ({ type: "move", line }));
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("functional core: every case passes on the right rules, and every rule bug fails a case of that rule", () => {
  assert.equal(CASES.length, 13);
  for (const k of CASES) assert.ok(passes(k, null), k.name);
  for (const b of BUGS) if (b.id !== "wiring") {
    const failing = CASES.filter((k) => !passes(k, b.id));
    assert.ok(failing.length > 0, b.id);
    assert.ok(failing.every((k) => k.rule === b.id), b.id);
  }
});

test("functional core: scenario 1, one function fits 5 of 13 cases and five of six bugs get through", () => {
  const k = suite(init().place);
  assert.deepEqual([k.real, k.fast, k.untested, k.ms], [5, 0, 8, 20_000]);
  assert.deepEqual(k.caught, ["wiring"]);
  assert.equal(k.missed.length, 5);
});

test("functional core: scenario 2, moving the five rules runs all 13 cases in about 4 seconds", () => {
  const s = play(init(), { type: "predict", value: "4" }, ...move(...RULES));
  const k = suite(s.place);
  assert.deepEqual([k.real, k.fast, k.untested, k.ms], [1, 13, 0, 4013]);
  assert.deepEqual(k.missed, []);
  assert.deepEqual(k.doubles, []);
  assert.ok(revealed(s));
  assert.equal(s.predict, PREDICT_ANSWER);
  assert.match(reading(s), /returns a plan/);
});

test("functional core: scenario 3, touching the outside from the core brings stand-ins back", () => {
  const clock = play(init(), ...move(...RULES, "now"));
  assert.deepEqual(suite(clock.place).doubles, ["clock"]);
  assert.ok(suite(clock.place).how.every((h) => h === "doubles"));
  assert.match(reading(clock), /stand-in/);
  assert.match(reading(play(init(), ...move(...RULES, "delete"))), /no plan to compare/);
  assert.match(reading(play(init(), ...move("now"))), /decides nothing/);
});

test("functional core: scenario 4, a wrong clock costs 7 backups when deciding and deleting share a loop, and none after the split", () => {
  assert.deepEqual(badNight(init().place), { removed: 7, total: 12, stopped: true });
  const split = play(init(), ...move(...RULES));
  assert.ok(planFirst(split.place));
  assert.deepEqual(badNight(split.place), { removed: 0, total: 12, stopped: true });
  assert.equal(badNight(play(split, ...move("delete")).place).removed, 7);
  assert.equal(badNight(play(split, ...move("hold")).place).removed, 7);
});

test("functional core: no split goes over the build budget, and each rule moved leaves fewer cases untested", () => {
  let s = init(), last = suite(s.place).untested;
  for (const r of RULES) {
    s = play(s, ...move(r));
    const k = suite(s.place);
    assert.ok(k.ms <= BUDGET_MS + 13, `${k.ms}`);
    assert.ok(k.untested <= last);
    last = k.untested;
  }
  assert.equal(last, 0);
  for (const w of WORK) assert.equal(suite(play(init(), ...move(w)).place).real, 5);
});

test("functional core: moving a line twice puts it back, and reset starts over", () => {
  const s = play(init(), ...move("age", "age"));
  assert.deepEqual(s.place, init().place);
  assert.equal(s.moves, 2);
  assert.deepEqual(play(s, { type: "night" }, { type: "reset" }), init());
});
