import { test } from "node:test";
import assert from "node:assert/strict";
import { T_MAX, T_MIN, curve, fastest, init, limit, phiOf, score, step, tail, zFor, type Action, type State } from "../src/playgrounds/distributed-systems-failure-detection/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const fixed = (s: State, timeout = s.timeout) => score(s.beats, { kind: "fixed", timeout });
const adaptive = (s: State, phi = s.phi) => score(s.beats, { kind: "adaptive", phi });

test("failure detection: a frozen node is declared dead by a 2 s timeout", () => {
  const s = run(init(), { type: "pause" });
  const f = fixed(s);
  assert.equal(f.falseAlarms, 1);
  assert.equal(f.alarms[0].cause, "pause");
  assert.equal(f.alarms[0].after, 2000);
  assert.equal(adaptive(s).falseAlarms, 1, "adapting does not help with a sudden freeze");
});

test("failure detection: at the moment of the alarm a freeze and a crash look the same", () => {
  const p = fixed(run(init(), { type: "pause" })).alarms[0];
  const c = fixed(run(init(), { type: "crash" })).alarms[0];
  assert.equal(p.from, c.from);
  assert.equal(p.after, c.after);
});

test("failure detection: surviving the freeze costs detection time", () => {
  const s = run(init(), { type: "pause" }, { type: "crash" });
  assert.equal(fixed(s, 5500).falseAlarms, 0);
  assert.equal(fixed(s, 5500).alarms.length, 1, "the crash is still found");
  assert.equal(fixed(s, 5500).alarms[0].after, 5500);
});

test("failure detection: under load the fixed timeout fires again and again, the adaptive one follows", () => {
  const s = run(init(), { type: "run", load: "light" }, { type: "run", load: "heavy" });
  assert.ok(fixed(s).falseAlarms > 10);
  assert.equal(adaptive(s).falseAlarms, 0);
  const early = limit(s.beats, 25, { kind: "adaptive", phi: 8 });
  const late = limit(s.beats, s.beats.length - 1, { kind: "adaptive", phi: 8 });
  assert.ok(early < 2000 && late > 2500, `${early} then ${late}`);
});

test("failure detection: on mixed load the adaptive curve is faster for the same number of false alarms", () => {
  const s = run(init(), { type: "run", load: "light" }, { type: "run", load: "heavy" });
  const f = curve(s.beats, "fixed"), a = curve(s.beats, "adaptive");
  for (const allowed of [0, 1, 2, 3]) assert.ok(fastest(a, allowed) < fastest(f, allowed), `allowed ${allowed}`);
});

test("failure detection: a longer timeout never adds false alarms", () => {
  const s = run(init(), { type: "run", load: "heavy" }, { type: "pause" });
  const ys = curve(s.beats, "fixed").map((p) => p.y);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] <= ys[i - 1]);
});

test("failure detection: phi is the log of the chance that the heartbeat is still coming", () => {
  assert.ok(Math.abs(tail(1.96) - 0.025) < 1e-4);
  assert.ok(Math.abs(tail(2.0001) - tail(1.9999)) < 1e-4, "both branches agree");
  assert.ok(Math.abs(phiOf(1000 + 2.3263 * 200, 1000, 200) - 2) < 1e-3);
  assert.ok(Math.abs(tail(zFor(8)) - 1e-8) < 1e-11);
});

test("failure detection: sliders clamp and reset restores the start", () => {
  let s = run(init(), { type: "timeout", ms: 99 });
  assert.equal(s.timeout, T_MIN);
  s = run(s, { type: "timeout", ms: 99999 });
  assert.equal(s.timeout, T_MAX);
  assert.deepEqual(run(s, { type: "crash" }, { type: "reset" }), init());
});
