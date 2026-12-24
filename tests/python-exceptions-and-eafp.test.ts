import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, CODES, MOMENTS, MS, init, outcome, revealed, step, type Action, type State,
} from "../src/playgrounds/python-exceptions-and-eafp/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s.runs);

test("python-exceptions-and-eafp: scenario, the check fails only when the cleanup falls into the gap", () => {
  const s = MOMENTS.reduce((acc, moment) => play(acc, { type: "moment", moment }, { type: "run" }), init());
  assert.deepEqual(s.runs.map((r) => r.outcome.page), ["render", "render", "render", null, null, null, "cache", "cache"]);
  assert.ok(met(s, "gap") && !met(s, "closed"));
});

test("python-exceptions-and-eafp: scenario, trying first survives every moment", () => {
  for (const code of ["narrow", "broad"] as const) {
    for (const moment of MOMENTS) assert.equal(outcome({ code, trouble: "deleted", moment }).error, null);
  }
  const s = play(init(), { type: "moment", moment: 5 }, { type: "run" }, { type: "code", code: "narrow" }, { type: "run" });
  assert.ok(met(s, "closed"));
});

test("python-exceptions-and-eafp: scenario, a broad except hides the typo behind a slow page", () => {
  const s = play(init(), { type: "guess", guess: "loud" }, { type: "code", code: "broad" }, { type: "trouble", trouble: "typo" }, { type: "run" });
  const o = s.last!.outcome;
  assert.ok(revealed(s) && met(s, "hide"));
  assert.deepEqual([o.page, o.ms, o.error, o.hidden], ["render", MS.render, null, "KeyError"]);
  assert.equal(MS.render / MS.cached, 200, "the challenge says 200 times slower");
  assert.equal(play(s, { type: "guess", guess: "slow" }).guess, "loud", "the guess is final");
});

test("python-exceptions-and-eafp: scenario, one line and one named error keep it visible", () => {
  let s = play(init(), { type: "code", code: "broad" }, { type: "trouble", trouble: "permission" }, { type: "run" });
  assert.equal(s.last!.outcome.hidden, "PermissionError");
  s = play(s, { type: "code", code: "narrow" }, { type: "run" });
  assert.equal(s.last!.outcome.error, "PermissionError");
  assert.ok(met(s, "show"));
});

test("python-exceptions-and-eafp: every run ends with one answer, and the cleanup shows up once", () => {
  for (const code of CODES) for (const trouble of ["none", "deleted", "typo", "permission"] as const) for (const moment of MOMENTS) {
    const o = outcome({ code, trouble, moment });
    assert.equal(o.events.filter((e) => e.kind === "answer").length, 1);
    assert.equal(o.events.filter((e) => e.kind === "cleanup").length, trouble === "deleted" ? 1 : 0);
    assert.equal(o.page === null, o.error !== null);
  }
});

test("python-exceptions-and-eafp: a moment selects the cleanup, a repeated run replaces the old one, reset restores", () => {
  const s = play(init(), { type: "trouble", trouble: "typo" }, { type: "moment", moment: 7 });
  assert.deepEqual(s.config, { code: "check", trouble: "deleted", moment: 7 });
  assert.equal(play(s, { type: "moment", moment: 99 }).config.moment, 7);
  assert.equal(play(s, { type: "run" }, { type: "run" }).runs.length, 1);
  assert.deepEqual(play(s, { type: "run" }, { type: "reset" }), init());
});
