import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FAULTS, FAULT_AT, SIGNALS, breached, firesAfter, init, outcome, runOf, step,
  type Action, type Config, type FaultId, type Signal, type State,
} from "../src/playgrounds/reliability-monitoring-golden-signals/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const pages = (...on: Signal[]): Config => ({ latencyAs: "p99", pages: Object.fromEntries(SIGNALS.map((s) => [s, on.includes(s)])) as Config["pages"] });
const seenBy = (f: FaultId) => SIGNALS.filter((s) => firesAfter(f, s, "p99") !== null);

test("signals: a healthy service crosses no limit", () => {
  for (const m of runOf(null)) for (const s of SIGNALS) for (const as of ["average", "p99"] as const) assert.ok(!breached(m, s, as), `${s} at ${m.t}`);
});

test("signals: instant failures make the average latency better", () => {
  const healthy = runOf(null)[20], bad = runOf("deploy")[20];
  assert.ok(bad.average < healthy.average * 0.85);
  assert.deepEqual(seenBy("deploy"), ["errors"]);
});

test("signals: a slow 2% shows in the p99 and not in the average", () => {
  const healthy = runOf(null)[20], slow = runOf("slow")[20];
  assert.ok(Math.abs(slow.average - healthy.average - 20) < 1);
  assert.ok(slow.p99 > healthy.p99 * 3);
  assert.equal(firesAfter("slow", "latency", "average"), null);
  assert.deepEqual(seenBy("slow"), ["latency"]);
});

test("signals: only saturation warns before the leak hurts anyone", () => {
  assert.equal(outcome("leak", pages("saturation")).hurt, 0);
  assert.ok(outcome("leak", pages("errors")).hurt > 100);
  assert.ok(firesAfter("leak", "saturation", "p99")! + 5 < firesAfter("leak", "errors", "p99")!);
});

test("signals: customers who never arrive show only in traffic and the outside probe", () => {
  assert.deepEqual(seenBy("edge"), ["traffic", "probe"]);
});

test("signals: a wrong answer with status 200 is invisible to all four", () => {
  assert.deepEqual(seenBy("wrong"), ["probe"]);
});

test("signals: each of the four golden signals has a fault only it sees among the four", () => {
  const four: Signal[] = ["latency", "traffic", "errors"];
  for (const s of four) assert.ok(FAULTS.some((f) => { const by = seenBy(f.id).filter((x) => x !== "probe"); return by.length === 1 && by[0] === s; }), s);
});

test("signals: the guided scenarios play out as described", () => {
  let s = run(init(), { type: "predict", value: "up" }, ...FAULTS.map((f): Action => ({ type: "inject", fault: f.id })));
  assert.equal(run(s, { type: "predict", value: "down" }).prediction, "up", "locked once the deploy has run");
  const caught = (x: State) => x.injected.filter((f) => outcome(f, x.config).after !== null).length;
  assert.equal(caught(s), 2);
  s = run(s, { type: "latencyAs", value: "p99" });
  assert.equal(caught(s), 3);
  s = run(s, { type: "page", signal: "traffic" }, { type: "page", signal: "saturation" });
  assert.equal(caught(s), 4);
  s = run(s, { type: "page", signal: "probe" });
  assert.equal(caught(s), 5);
  assert.equal(step(s, { type: "reset" }).injected.length, 0);
  assert.equal(FAULT_AT, 5);
});
