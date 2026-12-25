import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, STEPS, current, finished, init, logsAlone, step, totals, type Action, type Place, type State } from "../src/playgrounds/kubernetes-debugging-playbook/model.ts";

const act = (s: State, ...as: Action[]) => as.reduce(step, s);
/** Solve the current pod, opening the given places first. */
const solve = (s: State, ...places: Place[]) => act(s, { type: "step", step: current(s).stopped }, ...places.map((place): Action => ({ type: "look", place })), { type: "cause", cause: 0 });

test("scenario: six pods with one look each, state first", () => {
  let s = init();
  for (const c of CASES) {
    s = act(solve(s, c.id === "panic" ? "previous" : "describe"), { type: "next" });
  }
  assert.ok(finished(s));
  assert.deepEqual(totals(s), { pods: 6, looks: 6, empty: 0, wrong: 0, logs: 1 });
});

test("scenario: starting with the logs costs an empty look in five of six cases", () => {
  let s = init();
  for (const c of CASES) s = act(solve(s, "logs", c.id === "panic" ? "previous" : "describe"), { type: "next" });
  assert.equal(totals(s).empty, 5);
  assert.equal(logsAlone(CASES), 1);
});

test("the cases cover all five steps, and each has a place that shows the cause", () => {
  assert.deepEqual([...new Set(CASES.map((c) => c.stopped))], STEPS.map((x) => x.id));
  for (const c of CASES) {
    assert.ok(Object.values(c.looks).some((l) => l.clue), c.id);
    assert.deepEqual([...c.shown].sort(), [0, 1, 2], c.id);
  }
});

test("scenario: a Running pod with restarts is explained only by the previous container", () => {
  const c = CASES.find((x) => x.id === "panic")!;
  assert.deepEqual([c.looks.describe.clue, c.looks.logs.clue, c.looks.previous.clue], [false, false, true]);
});

test("a wrong step or cause is explained and counted, and a cause needs a look first", () => {
  const w = act(init(), { type: "step", step: "ready" });
  assert.ok(!w.note!.ok && w.phase === "step" && /not get that far/.test(w.note!.text));
  const s = act(w, { type: "step", step: "schedule" });
  assert.equal(act(s, { type: "cause", cause: 0 }), s);
  const e = act(s, { type: "look", place: "logs" }, { type: "cause", cause: 1 });
  assert.match(e.note!.text, /another place/);
  assert.equal(act(e, { type: "look", place: "describe" }, { type: "cause", cause: 0 }).solved[0].wrong, 2);
  const later = act(solve(init(), "describe"), { type: "next" }, { type: "step", step: "schedule" });
  assert.match(later.note!.text, /got further/);
});

test("purity, repeated looks, the end and reset", () => {
  const s = act(init(), { type: "step", step: "schedule" }), copy = structuredClone(s);
  const l = act(s, { type: "look", place: "logs" });
  assert.deepEqual(s, copy);
  assert.equal(act(l, { type: "look", place: "logs" }), l);
  assert.equal(act(s, { type: "next" }), s);
  assert.deepEqual(act(l, { type: "reset" }), init());
});
