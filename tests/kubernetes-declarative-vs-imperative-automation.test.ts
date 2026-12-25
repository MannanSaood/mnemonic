import { test } from "node:test";
import assert from "node:assert/strict";
import { SCRIPTS, init, step, wrong, type Action, type State } from "../src/playgrounds/kubernetes-declarative-vs-imperative-automation/model.ts";

const play = (s: State, ...actions: Action[]): State => actions.reduce(step, s);
const run: Action = { type: "run" };
const cut = (c: "none" | "download" | "settings"): Action => ({ type: "cut", cut: c });
const faults = (s: State, k: (typeof SCRIPTS)[number]) => wrong(s.sides[k].host, s.wanted);

test("one full run on an empty host: all three scripts are right", () => {
  const s = play(init(), cut("none"), run);
  for (const k of SCRIPTS) { assert.equal(s.sides[k].last?.outcome, "green"); assert.deepEqual(faults(s, k), []); }
});

test("a retry after a cut download: one fails, one says success on a broken host, one is right", () => {
  const s = play(init(), run, run);
  assert.equal(s.sides.steps.last?.outcome, "failed");
  assert.equal(s.sides.skip.last?.outcome, "green");
  assert.deepEqual(faults(s, "skip"), ["half a program", "the service crashes at start"]);
  assert.equal(s.sides.compare.last?.outcome, "green");
  assert.deepEqual(faults(s, "compare"), []);
  assert.ok(s.predicted && s.found.lie);
  assert.equal(s.sides.skip.lied, 1);
});

test("more retries never repair the skipping script's host", () => {
  const s = play(init(), run, run, run, run);
  assert.equal(s.sides.skip.host.app, "half");
  assert.equal(s.sides.skip.lied, 3);
});

test("a new setting reaches only the comparing host, and a second run changes nothing", () => {
  const s = play(init(), cut("none"), run, { type: "want", timeout: 60 }, run);
  assert.deepEqual(faults(s, "compare"), []);
  assert.deepEqual(faults(s, "skip"), ["the file says 30 s", "the service runs with 30 s"]);
  assert.ok(s.found.follow);
  const t = step(s, run);
  assert.deepEqual(t.sides.compare.host, s.sides.compare.host);
});

test("an edit by hand is put back by the comparing script only", () => {
  const s = play(init(), cut("none"), run, { type: "hand", timeout: 5 }, run);
  assert.deepEqual(faults(s, "compare"), []);
  assert.deepEqual(faults(s, "skip"), ["the file says 5 s"]);
});

test("restart only after a change: a cut before the service step leaves the old setting running for good", () => {
  const s = play(init(), cut("none"), run, { type: "want", timeout: 60 }, cut("settings"), run, run, run);
  assert.equal(s.sides.compare.last?.outcome, "green");
  assert.deepEqual(faults(s, "compare"), ["the service runs with 30 s"]);
  assert.ok(s.found.stale && !s.found.healed);
  const t = play(s, { type: "restart", restart: "running" }, run);
  assert.deepEqual(faults(t, "compare"), []);
  assert.ok(t.found.healed);
});

test("a cut is used for one run only", () => {
  assert.equal(step(init(), run).cut, "none");
});
