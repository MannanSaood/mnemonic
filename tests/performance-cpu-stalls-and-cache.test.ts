import { test } from "node:test";
import assert from "node:assert/strict";
import { JOBS, START, init, met, run, speedup, step, type Action, type State } from "../src/playgrounds/performance-cpu-stalls-and-cache/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, eps = 0.02) => assert.ok(Math.abs(a - b) <= eps * Math.abs(b), `${a} is not close to ${b}`);
const { sweep, token } = JOBS;

test("stalls: one busy CPU works and the other waits", () => {
  const s = run(sweep, START), t = run(token, START);
  near(s.ms, 413);
  near(s.cycles, 62);
  near(s.ipc, 0.13);
  assert.ok(s.waiting > 0.96);
  near(t.ms, 373);
  near(t.ipc, 3.57);
  assert.ok(t.waiting < 0.12);
});

test("stalls: half the instructions help only the job that works", () => {
  const half = { ...START, loop: "half" } as const;
  near(speedup(sweep, half), 1.016, 0.005);
  near(speedup(token, half), 1.8);
});

test("stalls: packing the field helps only the job that waits", () => {
  const packed = { ...START, memory: "packed" } as const;
  near(speedup(sweep, packed), 17.7);
  near(run(sweep, packed).ms, 23.3);
  near(run(sweep, packed).ipc, 2.29);
  assert.ok(speedup(token, packed) < 1.13);
});

test("stalls: a faster clock leaves the waiting time as it is and lowers the IPC", () => {
  const fast = { ...START, clock: "4.5" } as const;
  assert.equal(run(sweep, fast).waitNs, run(sweep, START).waitNs);
  assert.ok(speedup(sweep, fast) < 1.02);
  assert.ok(run(sweep, fast).ipc < run(sweep, START).ipc);
  near(speedup(token, fast), 1.42);
});

test("stalls: useless instructions raise the IPC and the time", () => {
  const more = { ...START, loop: "double" } as const;
  assert.ok(run(sweep, more).ipc > 1.9 * run(sweep, START).ipc);
  assert.ok(run(sweep, more).ms > run(sweep, START).ms);
  assert.deepEqual(met(more), ["hollow"]);
});

test("stalls: the scenarios reach all three goals, the guess locks, reset clears", () => {
  let s = play(init(), { type: "guess", value: "twice" }, { type: "set", patch: { loop: "half" } }, { type: "guess", value: "barely" });
  assert.equal(s.guess, "twice");
  assert.deepEqual(s.goals, ["token"]);
  s = play(s, { type: "set", patch: { loop: "same", memory: "packed" } }, { type: "set", patch: { loop: "double", memory: "record" } });
  assert.equal(s.goals.length, 3);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
