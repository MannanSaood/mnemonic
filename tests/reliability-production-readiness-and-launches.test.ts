import { test } from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, finished, init, launch, lost, step, takeaway, untilDone, type Action, type QuestionId, type State } from "../src/playgrounds/reliability-production-readiness-and-launches/model.ts";

const best: QuestionId[] = ["load", "down", "off"];
const idle: QuestionId[] = ["docs", "tests", "sign"];
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("launch: with no review and everyone at once, two launches fail 103,000 checkouts", () => {
  const r = untilDone("all", []);
  assert.deepEqual(r.attempts.map((a) => a.failed), [63000, 40000, 0]);
  assert.deepEqual(r.attempts[0].found.sort(), ["app", "quota"]);
  assert.deepEqual(r.attempts[1].found, ["down"]);
});

test("launch: questions that change nothing cost the same as no review", () => {
  for (const pace of ["all", "steps"] as const) assert.equal(untilDone(pace, idle).failed, untilDone(pace, []).failed);
});

test("launch: the best three questions still leave one problem", () => {
  const all = untilDone("all", best), steps = untilDone("steps", best);
  assert.equal(all.failed, 300);
  assert.equal(steps.failed, 11);
  assert.deepEqual(steps.attempts[0].found, ["app"]);
  assert.equal(steps.attempts[0].noticed, 10);
  assert.ok(all.failed / steps.failed > 25 && all.failed / steps.failed < 35);
});

test("launch: small steps without a switch leave 40 minutes of failures at each stop", () => {
  const r = untilDone("steps", []);
  assert.equal(r.failed, 16945);
  for (const a of r.attempts) if (a.off !== null) assert.equal(a.off - a.noticed!, 40);
  assert.equal(untilDone("steps", ["off"]).failed, 1811);
});

test("launch: a clean launch reaches everyone", () => {
  const a = launch("steps", best, ["app"]);
  assert.equal(a.off, null);
  assert.equal(a.failed, 0);
  assert.equal(a.share.at(-1), 100);
  assert.equal(a.share.length, 120);
});

test("launch: play the plan the lesson recommends", () => {
  let s = play(init(), { type: "predict", value: "30" }, ...best.map((id): Action => ({ type: "ask", id })), { type: "ask", id: "docs" }, { type: "pace", value: "steps" });
  assert.deepEqual(s.asked, best, "there is time for three questions");
  s = play(s, { type: "launch" });
  assert.equal(finished(s), false);
  assert.equal(play(s, { type: "pace", value: "all" }).pace, "steps", "the plan is fixed once launched");
  s = play(s, { type: "launch" });
  assert.equal(finished(s), true);
  assert.equal(lost(s), 11);
  assert.equal(play(s, { type: "launch" }), s);
  assert.deepEqual(play(s, { type: "replan" }), { ...init(), prediction: "30" });
});

test("launch: every plan ends and has a takeaway with no holes", () => {
  const ids = QUESTIONS.map((q) => q.id);
  for (const a of ids) for (const b of ids) for (const c of ids) for (const pace of ["all", "steps"] as const) {
    const asked = [...new Set([a, b, c])];
    assert.ok(untilDone(pace, asked).attempts.length <= 4);
    assert.doesNotMatch(takeaway(asked, pace), /null|NaN|undefined/);
  }
});
