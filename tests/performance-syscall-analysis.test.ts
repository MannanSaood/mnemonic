import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EVENTS, FIXES, busy, callsPerEvent, capacity, idle, init, lateMs, sorted, step, table, trace,
  type Action, type State,
} from "../src/playgrounds/performance-syscall-analysis/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("syscall table: the top row at low load is mostly waiting for work", () => {
  const top = sorted(table([], 50), "time")[0];
  assert.equal(top.call, "epoll_wait");
  assert.ok(top.idleMs / top.ms > 0.7);
  assert.equal(Math.round(idle([], 50)), 13326);
});

test("syscall table: under full load the idle time is gone and the relay falls behind", () => {
  assert.equal(idle([], 200), 0);
  assert.equal(Math.floor(capacity([])), 149);
  assert.ok(lateMs([], 200) > 1600 && lateMs([], 200) < 1750);
  assert.equal(lateMs([], 50), 0);
});

test("syscall table: the table is the trace of one event times 1,000, plus idle time", () => {
  for (const f of [[], ["secret"], FIXES] as (typeof FIXES)[]) {
    const own = trace(f).filter((s) => s.call === null).reduce((a, s) => a + s.us, 0);
    const ms = table(f, 50).reduce((a, r) => a + r.ms, 0);
    assert.ok(Math.abs(ms - ((busy(f) - own + idle(f, 50)) * EVENTS) / 1000) < 1e-6);
  }
  assert.equal(callsPerEvent([]), 17);
});

test("syscall table: read is called most and holds almost no time", () => {
  const rows = table([], 200);
  const read = sorted(rows, "calls")[0];
  assert.equal(read.call, "read");
  assert.ok(read.ms / rows.reduce((a, r) => a + r.ms, 0) < 0.01);
});

test("syscall table: only the fsync brings the relay over 200 a second by itself", () => {
  assert.deepEqual(FIXES.filter((f) => capacity([f]) >= 200), ["fsync"]);
  assert.equal(Math.floor(capacity(["secret"])), 150);
  assert.equal(callsPerEvent(["secret"]), 12);
  assert.equal(Math.floor(capacity(["prefetch"])), 149);
  assert.equal(Math.floor(capacity(["reuse"])), 166);
  assert.equal(Math.floor(capacity(["fsync"])), 223);
  assert.equal(Math.floor(capacity(["secret", "reuse", "fsync"])), 262);
});

test("syscall table: actions", () => {
  let s = run(init(), { type: "guess", value: "slow" }, { type: "trace" }, { type: "guess", value: "idle" });
  assert.equal(s.guess, "slow");
  s = run(s, { type: "row", value: "fsync" }, { type: "fix", value: "fsync" });
  assert.equal(s.row, null, "a row that is gone cannot stay selected");
  s = run(s, { type: "fix", value: "secret" }, { type: "fix", value: "fsync" });
  assert.deepEqual(s.fixes, ["secret"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
