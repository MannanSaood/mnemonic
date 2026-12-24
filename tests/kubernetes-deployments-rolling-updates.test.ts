import { test } from "node:test";
import assert from "node:assert/strict";
import { init, limits, readyFor, rejected, step, type Settings, type State } from "../src/playgrounds/kubernetes-deployments-rolling-updates/model.ts";

const play = (patch: Partial<Settings> = {}): State => step(step(init(), { type: "set", patch }), { type: "run" });
const last = (s: State) => s.run!.frames[s.run!.frames.length - 1];
const failed = (s: State) => s.run!.overload + s.run!.broken;

test("percentages round up for surge and down for unavailable; both cannot be zero", () => {
  assert.deepEqual(limits({ replicas: 10, surge: 25, unavailable: 25 }), { surge: 3, unavailable: 2 });
  assert.deepEqual(limits({ replicas: 3, surge: 25, unavailable: 25 }), { surge: 1, unavailable: 0 });
  assert.deepEqual(limits({ replicas: 10, surge: 0, unavailable: 5 }), { surge: 0, unavailable: 1 });
  assert.ok(rejected({ surge: 0, unavailable: 0 }));
  assert.equal(play({ surge: 0, unavailable: 0 }).run, null);
});

test("defaults with an honest bad version: 8 old pods keep serving, 5 new ones wait, nothing fails", () => {
  const s = play();
  assert.equal(s.run!.doneAt, null);
  assert.deepEqual([last(s).v1, last(s).v2, last(s).v2Waiting], [8, 0, 5]);
  assert.equal(failed(s), 0);
  assert.ok(s.found.stall);
});

test("the same broken version with a readiness probe that lies replaces every working pod", () => {
  const s = play({ health: "lying" });
  assert.equal(s.run!.doneAt, 40);
  assert.ok(s.run!.minAvailable >= 8, "Kubernetes sees nothing wrong");
  assert.equal(s.run!.minServing, 0);
  assert.ok(s.run!.broken > 0 && s.found.outage);
});

test("a stalled rollout at full load still sheds the capacity that maxUnavailable gave away", () => {
  const s = play({ load: 100 });
  assert.equal(s.run!.overload, 20 * s.run!.frames.length);
  assert.equal(failed(play({ load: 100, unavailable: 0 })), 0);
});

test("maxUnavailable 100% leaves nothing to protect, even with honest readiness", () => {
  const s = play({ unavailable: 100 });
  assert.equal(last(s).v1, 0);
  assert.equal(s.run!.minServing, 0);
});

test("surge buys speed with pods, unavailability with capacity", () => {
  const good = (p: Partial<Settings>) => play({ health: "good", load: 100, ...p });
  const slow = good({ surge: 10, unavailable: 0 });
  assert.deepEqual([slow.run!.doneAt, slow.run!.peak, failed(slow)], [200, 11, 0]);
  const wide = good({ surge: 100, unavailable: 0 });
  assert.deepEqual([wide.run!.doneAt, wide.run!.peak, failed(wide)], [20, 20, 0]);
  assert.ok(wide.found.fast);
  const lean = good({ surge: 0, unavailable: 50 });
  assert.deepEqual([lean.run!.doneAt, lean.run!.peak, lean.run!.minAvailable], [40, 10, 5]);
  assert.ok(failed(lean) > 0);
});

test("the limits hold in every frame, for many settings", () => {
  for (const replicas of [3, 7, 10, 20]) for (const surge of [0, 10, 25, 100]) for (const unavailable of [0, 10, 25, 60]) for (const health of ["good", "stuck", "lying"] as const) {
    if (rejected({ surge, unavailable })) continue;
    const r = play({ replicas, surge, unavailable, health }).run!;
    assert.ok(r.peak <= replicas + r.surge);
    assert.ok(r.minAvailable >= replicas - r.unavailable);
    assert.equal(r.doneAt === null, health === "stuck");
  }
});

test("minReadySeconds catches a version that dies 10 s after it is ready", () => {
  const p = { v: 2 as const, born: 0 };
  assert.deepEqual([19, 20, 29, 30, 60].map((t) => readyFor(p, t, { start: 20, health: "dies" })), [-1, 0, 9, -1, 0]);
  const blind = play({ health: "dies" });
  assert.ok(blind.run!.frames.some((f) => f.v1 === 3), "with 0 s, 7 old pods are gone before the first crash");
  assert.ok(failed(blind) > 0);
  const careful = play({ health: "dies", minReady: 15 });
  assert.equal(last(careful).v1, 8);
  assert.ok(careful.found.caught);
});

test("undo returns every replica to v1, from a stall and from an outage", () => {
  for (const health of ["stuck", "lying"] as const) {
    const s = step(play({ health }), { type: "undo" });
    assert.ok(s.run!.doneAt! >= s.undoAt!);
    assert.deepEqual([last(s).v1, last(s).v2, last(s).v2Waiting, last(s).serving], [10, 0, 0, 10]);
  }
});

test("settings are clamped and reset works", () => {
  assert.equal(step(init(), { type: "set", patch: { replicas: 500 } }).settings.replicas, 20);
  assert.deepEqual(step(play(), { type: "reset" }), init());
});
