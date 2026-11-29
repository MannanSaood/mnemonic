import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLASSES, LINES, SLICE, STEPS, UNIT_COSTS, SHARE_ANSWER, init, logPos, score, simulate, step, summary,
  type Action, type State,
} from "../src/playgrounds/what-an-os-does/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const base = { batched: false, cached: false, neighbour: false };
const by = (r: ReturnType<typeof simulate>, id: string) => r.steps.find((s) => s.id === id)!;

test("os: as the batch starts, over half of its time is not the shipper's own code", () => {
  const r = simulate(base);
  assert.ok(r.osShare > 0.5, `${r.osShare}`);
  assert.equal(SHARE_ANSWER(r.osShare), "most");
  assert.ok(r.us.syscall > r.us.user, "10,000 small writes cost more than parsing 10,000 lines");
  assert.equal(by(r, "spool").calls, LINES);
});

test("os: one write per batch turns 10,000 trips into one and the OS share falls below a quarter", () => {
  const per = simulate(base), once = simulate({ ...base, batched: true });
  assert.equal(by(once, "spool").calls, 1);
  assert.ok(by(once, "spool").total < by(per, "spool").total / 50);
  assert.ok(once.osShare < 0.25, `${once.osShare}`);
  assert.equal(once.us.user, per.us.user, "your code did not change");
});

test("os: reading the log a second time skips the SSD wait", () => {
  const cold = simulate({ ...base, batched: true }), warm = simulate({ ...base, batched: true, cached: true });
  assert.ok(by(cold, "read").us.device > 0);
  assert.equal(by(warm, "read").us.device, 0);
  assert.ok(by(warm, "read").total < by(cold, "read").total / 4);
  assert.ok(by(cold, "read").switches > by(warm, "read").switches, "a cold read blocks, so it switches");
});

test("os: a CPU-bound neighbour roughly doubles the CPU-heavy part and adds forced switches", () => {
  const cfg = { batched: true, cached: true, neighbour: false };
  const alone = simulate(cfg), shared = simulate({ ...cfg, neighbour: true });
  const cpu = alone.us.user + alone.us.syscall + alone.us.fault;
  assert.equal(shared.us.user, alone.us.user);
  assert.ok(shared.us.cpuwait >= SLICE * Math.floor(cpu / SLICE) - SLICE, `${shared.us.cpuwait}`);
  assert.ok(shared.total > 1.7 * alone.total);
  assert.ok(shared.switches > alone.switches);
  assert.equal(alone.us.cpuwait, 0);
});

test("os: steps that only run your code never ask the kernel, even the clock read", () => {
  const r = simulate(base);
  for (const d of STEPS) {
    const s = by(r, d.id);
    const asked = s.calls > 0 || s.faults > 0 || s.us.device > 0;
    assert.equal(asked, d.asksKernel, d.id);
  }
  assert.equal(by(r, "clock").calls, 0, "clock reads go through the vDSO");
  assert.ok(by(r, "buffer").faults > 0 && by(r, "buffer").calls === 0, "a first touch faults without a system call");
});

test("os: every microsecond is accounted for", () => {
  for (const b of [false, true]) for (const c of [false, true]) for (const n of [false, true]) {
    const r = simulate({ batched: b, cached: c, neighbour: n });
    const sum = r.steps.reduce((a, s) => a + s.total, 0);
    assert.ok(Math.abs(sum - r.total) < 1e-6);
    assert.ok(Math.abs(CLASSES.reduce((a, k) => a + r.us[k], 0) - r.total) < 1e-6);
  }
});

test("os: unit costs climb by orders of magnitude and the log scale orders them", () => {
  for (let i = 1; i < UNIT_COSTS.length; i++) assert.ok(UNIT_COSTS[i].us >= UNIT_COSTS[i - 1].us, UNIT_COSTS[i].what);
  const syscall = UNIT_COSTS.find((u) => u.cls === "syscall")!, fsync = UNIT_COSTS.find((u) => u.what.startsWith("fsync"))!;
  assert.ok(fsync.us / syscall.us >= 1000);
  assert.equal(logPos(0.01), 0);
  assert.equal(logPos(100_000), 1);
  assert.ok(logPos(1) > logPos(0.1));
});

test("os: the guided run locks the marks and the guess, then the summary uses the reader's runs", () => {
  let s = run(init(), { type: "mark", id: "clock", mark: "kernel" }, { type: "mark", id: "spool", mark: "kernel" }, { type: "guess", guess: "small" }, { type: "run" });
  assert.deepEqual(score(s.marks), { right: 1, marked: 2 });
  assert.equal(run(s, { type: "mark", id: "clock", mark: "user" }).marks.clock, "kernel", "marks lock after a run");
  assert.equal(run(s, { type: "guess", guess: "most" }).guess, "small", "guess locks after the default run");
  s = run(s, { type: "toggle", key: "batched" }, { type: "run" }, { type: "toggle", key: "cached" }, { type: "run" });
  assert.equal(s.runs.length, 3);
  const sum = summary(s.runs, s.last!);
  assert.equal(sum.slowest.config.batched, false);
  assert.equal(sum.fastest.config.cached, true);
  assert.equal(summary([simulate(base)], simulate(base)).biggest.id, "spool");
  assert.equal(run(s, { type: "reset" }).runs.length, 0);
});
