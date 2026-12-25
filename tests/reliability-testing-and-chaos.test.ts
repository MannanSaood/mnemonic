import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS, SHARES, canFix, challengeDone, experiment, init, score, step, takeaway, type Action, type State, type Stop } from "../src/playgrounds/reliability-testing-and-chaos/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("chaos: a failure everybody expected teaches nothing and still costs customers", () => {
  const r = experiment("gateway", 1, "auto", false);
  assert.equal(r.learned, "nothing");
  assert.equal(r.lost, 60);
});

test("chaos: the same weakness is found at 1% and at 100%, for very different prices", () => {
  const small = experiment("slow", 1, "auto", false), large = experiment("slow", 100, "none", false);
  assert.equal(small.learned, "weakness");
  assert.equal(large.learned, "weakness");
  assert.equal(small.lost, 18);
  assert.equal(large.lost, 17880);
});

test("chaos: the automatic stop is worth ten times the minutes", () => {
  assert.equal(experiment("slow", 10, "auto", false).lost, 179);
  assert.equal(experiment("slow", 10, "none", false).lost, 1788);
});

test("chaos: a small share cannot show a weakness that needs load, and then both groups suffer", () => {
  for (const share of [1, 10]) assert.equal(experiment("cache", share, "auto", false).learned, "confirmed");
  const r = experiment("cache", 50, "auto", false);
  assert.equal(r.learned, "weakness");
  assert.equal(r.rest, r.test);
  assert.equal(r.lost, 2388);
});

test("chaos: an experiment that holds runs to the end and costs nothing", () => {
  const r = experiment("rates", 100, "auto", false);
  assert.deepEqual([r.held, r.minutes, r.lost], [true, 10, 0]);
});

test("chaos: unknown weaknesses can be repaired only after they were found", () => {
  let s = play(init(), { type: "fault", id: "slow" });
  assert.equal(canFix(s), false);
  assert.equal(play(s, { type: "fix" }), s);
  s = play(s, { type: "run" });
  assert.equal(canFix(s), true);
  s = play(s, { type: "fix" }, { type: "share", value: 100 }, { type: "run" });
  assert.equal(s.runs[1].held, true);
  assert.equal(canFix(s), false);
});

test("chaos: the guided run finds both weaknesses and does all challenges", () => {
  const s = play(init(),
    { type: "predict", value: "nothing" },
    { type: "fix" }, { type: "run" },
    { type: "fault", id: "slow" }, { type: "run" },
    { type: "fault", id: "cache" }, { type: "run" }, { type: "share", value: 50 }, { type: "run" });
  for (const id of ["slow", "cache", "gateway"] as const) assert.equal(challengeDone(s, id), true);
  const x = score(s);
  assert.equal(x.found, 2);
  assert.equal(x.nothing, 0);
  assert.equal(x.lost, 18 + 2388);
  assert.ok(x.reckless > 20 * x.lost);
  assert.equal(challengeDone(play(init(), { type: "run" }), "gateway"), false, "running the known failure does not count");
});

test("chaos: every run has a takeaway with no holes", () => {
  for (const f of FAULTS) for (const share of SHARES) for (const stop of ["auto", "watch", "none"] as Stop[]) {
    let s = play(init(), { type: "fault", id: f.id }, { type: "share", value: share }, { type: "stop", value: stop }, { type: "run" });
    assert.match(takeaway(s), /\w{3}/);
    assert.doesNotMatch(takeaway(s), /null|NaN|undefined/);
    s = play(s, { type: "fix" }, { type: "run" });
    assert.doesNotMatch(takeaway(s), /null|NaN|undefined/);
  }
});
