import { test } from "node:test";
import assert from "node:assert/strict";
import { cpu, cpus, init, outcome, pct, step, type Action, type State } from "../src/playgrounds/linux-interrupts-and-deferred-work/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const SPREAD: Action = { type: "spread" };

test("interrupts: one CPU is full, one packet in six is lost, and the average says 40%", () => {
  const o = outcome(init());
  assert.equal(o.lost, 40_000);
  assert.equal(pct(o.busy), "40%");
  assert.equal(o.fullest, 1);
  assert.equal(cpu(init(), 0).ksoftirqd, true);
  assert.equal(cpu(init(), 0).slowdown.toFixed(1), "5.0");
});

test("interrupts: spreading them removes the loss, at a similar average", () => {
  const s = go(init(), SPREAD), o = outcome(s);
  assert.equal(o.lost, 0);
  assert.equal(pct(o.busy), "44%");
  assert.equal(pct(o.fullest), "44%");
  assert.equal(s.worst?.lost, 40_000);
  assert.ok(cpus(s).every((c) => c.interrupts > 0));
});

test("interrupts: moving a single queue is already enough here", () => {
  const s = go(init(), { type: "move", queue: 3, cpu: 2 });
  assert.equal(outcome(s).lost, 0);
  assert.equal(pct(cpu(s, 0).soft), "72%");
  assert.equal(pct(cpu(s, 2).soft), "24%");
});

test("interrupts: one connection stays on one CPU, wherever the interrupts go", () => {
  const s = go(init(), SPREAD, { type: "senders", value: "one" });
  assert.equal(outcome(s).lost, 40_000);
  assert.equal(outcome(s).used, 1);
  assert.equal(outcome(go(s, { type: "move", queue: 0, cpu: 3 })).lost, 40_000);
});

test("interrupts: double the load still fits when it is spread", () => {
  const s = go(init(), SPREAD, { type: "rate", value: 480_000 });
  assert.equal(outcome(s).lost, 0);
  assert.equal(pct(outcome(s).fullest), "68%");
  assert.equal(outcome(go(s, { type: "together" })).lost, 280_000);
});

test("interrupts: work is conserved, and reset starts over", () => {
  for (const c of cpus(init())) {
    assert.ok(Math.abs(c.soft + c.worker + c.idle - 1) < 1e-9);
    assert.equal(c.handled + c.lost, c.packets);
  }
  assert.deepEqual(go(init(), SPREAD, { type: "guess", value: "cpu" }, { type: "reset" }), init());
});
