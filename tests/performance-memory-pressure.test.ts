import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RAM, freeAlarm, init, memory, psiAlarm, result, step, type Action, type State,
} from "../src/playgrounds/performance-memory-pressure/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const add: Action = { type: "add" };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("memory pressure: the parts always add up to the RAM", () => {
  for (const archive of [false, true]) for (let j = 0; j < 7; j++) {
    const m = memory(j, archive);
    near(m.heap + m.cache + m.free, RAM);
  }
});

test("memory pressure: reading the archive uses up free memory and slows nothing", () => {
  const before = result(0, false), after = result(0, true);
  near(before.free, 3.8);
  near(after.free, 0.1);
  near(after.available, before.available);
  assert.equal(after.p99, before.p99);
  assert.equal(after.some, 0);
  assert.ok(freeAlarm(after) && !psiAlarm(after));
});

test("memory pressure: free stays at 0.1 GB from healthy to thrashing, and PSI grows step by step", () => {
  const rs = [0, 1, 2, 3, 4, 5, 6].map((j) => result(j, true));
  assert.ok(rs.every((r) => Math.abs(r.free - 0.1) < 1e-9 && !r.oom));
  assert.deepEqual(rs.map((r) => Math.round(r.some)), [0, 0, 0, 0, 19, 81, 100]);
  assert.deepEqual(rs.map((r) => r.p99), [24, 24, 24, 24, 31, 67, 3120]);
  assert.ok(rs.every((r) => r.full <= r.some));
  assert.ok(rs[4].full < rs[4].some, "one worker waits while the other runs");
  assert.ok(Math.abs(rs[5].available - 1.2) < 1e-9, "available still counts index pages that are in use");
  assert.ok(result(7, true).oom);
});

test("memory pressure: some and full match the lanes", () => {
  const r = result(5, true);
  r.someAt.forEach((v, t) => assert.equal(v, r.lanes.some((l) => l[t] === 3)));
  r.fullAt.forEach((v, t) => assert.equal(v, r.lanes.some((l) => l[t] === 3) && !r.lanes.some((l) => l[t] === 2)));
});

test("memory pressure: the guided run, PSI warns three jobs before the kill", () => {
  let s = run(init(), { type: "guess", value: "slow" }, { type: "archive" });
  assert.equal(run(s, { type: "guess", value: "same" }).guess, "slow", "the prediction is locked");
  s = run(s, add, add, add, add, add, add, add);
  assert.equal(s.rows.find((r) => freeAlarm(r.r))!.what, "read the archive");
  assert.equal(s.rows.find((r) => psiAlarm(r.r))!.what, "job 4");
  assert.equal(s.rows.find((r) => r.r.oom)!.what, "job 7");
  assert.equal(run(s, add), s, "nothing starts after the kill");
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("memory pressure: a free-memory gate refuses everything, a pressure gate admits four", () => {
  const start = run(init(), { type: "archive" });
  const free = run(start, { type: "gate", value: "free" }, add, add);
  assert.deepEqual([free.jobs, free.refused], [0, 2]);
  const psi = run(start, { type: "gate", value: "psi" }, add, add, add, add, add, add);
  assert.deepEqual([psi.jobs, psi.refused], [4, 2]);
  assert.equal(result(psi.jobs, true).p99, 31);
});
