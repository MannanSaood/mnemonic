import { test } from "node:test";
import assert from "node:assert/strict";
import { fillsCore, init, measure, nextChange, start, step, tick, type Action, type State } from "../src/playgrounds/operating-systems-the-process-abstraction/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const near = (a: number, b: number, eps = 0.02) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test("process: four busy webhook workers keep one core 20% busy and are mostly blocked", () => {
  const r = measure("webhook", 4);
  near(r.cpu, 0.2);
  near(r.blocked, 3.8, 0.05);
  near(r.perSec, 40, 0.5);
});

test("process: 20 webhook workers fill the core, and 40 only add ready time", () => {
  assert.equal(fillsCore("webhook"), 20);
  const full = measure("webhook", 20), over = measure("webhook", 40);
  near(full.cpu, 1);
  near(full.perSec, 200, 1);
  near(over.perSec, 200, 1);
  assert.ok(over.ready > 15);
  assert.ok(over.msPerJob > full.msPerJob * 1.8);
});

test("process: a CPU-only job fills the core with one worker", () => {
  const one = measure("export", 1), four = measure("export", 4);
  near(one.cpu, 1);
  near(one.perSec, four.perSec, 0.5);
  near(four.ready, 3);
  assert.equal(four.blocked, 0);
});

test("process: a slower merchant blocks the workers longer and idles the core more", () => {
  assert.ok(measure("slow", 4).cpu < measure("webhook", 4).cpu / 4);
});

test("process: a worker goes ready, running, blocked, then ready, never blocked to running", () => {
  let sim = start("webhook", 2);
  const seen = new Set<string>();
  for (let i = 0; i < 12; i++) {
    const r = nextChange(sim);
    r.moved.forEach((m) => seen.add(`${m.from}>${m.to}`));
    sim = r.sim;
  }
  assert.deepEqual([...seen].sort(), ["blocked>ready", "ready>running", "running>blocked"]);
});

test("process: at most one runs, and every worker is in exactly one state", () => {
  let sim = start("export", 4);
  for (let i = 0; i < 500; i++) {
    sim = tick(sim).sim;
    assert.ok(sim.workers.filter((w) => w.state === "running").length <= 1);
    assert.equal(sim.workers.filter((w) => w.state === "ready").length, sim.ready.length);
  }
});

test("process: settings restart the live view and keep the measured runs", () => {
  const s = run(init(), { type: "next" }, { type: "run" }, { type: "workers", n: 20 }, { type: "run" }, { type: "run" });
  assert.equal(s.runs.length, 2);
  assert.equal(s.live.t, 0);
  assert.equal(run(s, { type: "reset" }).runs.length, 0);
});
