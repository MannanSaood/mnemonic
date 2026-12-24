import { test } from "node:test";
import assert from "node:assert/strict";
import { BASELINE, BUDGET, daysOf, init, replay, replayAll, step, total, type Action, type ActionId, type State, type Who } from "../src/playgrounds/reliability-blameless-postmortems/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const minutes = (c: ActionId[], who: Who = "marc") => total(replayAll(c, who));
const ask = (why: "possible" | "right" | "bad" | "late"): Action => ({ type: "ask", why });
const toggle = (action: ActionId): Action => ({ type: "toggle", action });

test("postmortem: retraining and a warning change nothing when someone else is on call", () => {
  assert.equal(BASELINE, 345);
  const s = run(init(), { type: "replay" });
  assert.equal(s.runs[0].minutes, 345);
  assert.ok(s.runs[0].outcomes.every((o) => !o.helped.length));
});

test("postmortem: retraining helps once, when the same person meets the same trap", () => {
  const s = run(init(), { type: "who", who: "priya" }, { type: "replay" });
  assert.equal(s.runs[0].minutes, 205);
  assert.deepEqual(s.runs[0].outcomes.map((o) => o.prevented), [true, false, false]);
  assert.equal(minutes(["warning"], "priya"), BASELINE);
});

test("postmortem: actions open only after their question, and stay in budget", () => {
  let s = run(init(), toggle("access"));
  assert.ok(!s.chosen.includes("access"));
  s = run(s, ask("possible"), ask("late"), toggle("access"));
  assert.equal(daysOf(s.chosen), BUDGET);
  s = run(s, toggle("alert"));
  assert.ok(!s.chosen.includes("alert"), "over budget");
  s = run(s, toggle("retrain"), toggle("warning"), toggle("alert"), { type: "replay" });
  assert.deepEqual([...s.chosen].sort(), ["access", "alert"]);
  assert.equal(s.runs[0].minutes, 20);
});

test("postmortem: three cheaper actions also fill the budget and help everywhere", () => {
  const c: ActionId[] = ["prompt", "hold", "alert"];
  assert.equal(daysOf(c), BUDGET);
  assert.deepEqual(replayAll(c, "marc").map((o) => o.minutes), [0, 15, 20]);
});

test("postmortem: a typed name stops people, not scripts, and only the alert sees the bad release", () => {
  assert.equal(replay("terminal", ["prompt"], "marc").prevented, true);
  assert.equal(replay("script", ["prompt"], "marc").minutes, 140);
  assert.equal(replay("worker", ["access", "prompt", "hold"], "marc").minutes, 65);
  assert.equal(replay("worker", ["alert"], "marc").minutes, 20);
});

test("postmortem: predictions lock after a replay, and reset clears", () => {
  const s = run(init(), { type: "predict", value: "all" }, { type: "replay" }, { type: "predict", value: "none" });
  assert.equal(s.prediction, "all");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
