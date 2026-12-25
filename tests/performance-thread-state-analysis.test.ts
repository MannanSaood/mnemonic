import { test } from "node:test";
import assert from "node:assert/strict";
import {
  INCS, STATES, WINDOW, biggest, helped, init, result, revealed, shown, solved, step,
  type Action, type State,
} from "../src/playgrounds/performance-thread-state-analysis/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("thread states: four workers, the same 400 ms, four different states", () => {
  for (const i of INCS) assert.equal(shown(result(i, null).ms), 400);
  assert.deepEqual(INCS.map((i) => biggest(result(i, null))), ["lock", "ready", "net", "run"]);
});

test("thread states: the states add up to the whole invoice, and lanes cover the window", () => {
  for (const i of INCS) {
    const r = result(i, null);
    assert.ok(Math.abs(STATES.reduce((a, k) => a + r.share[k], 0) - r.ms) < 0.01);
    for (const l of r.lanes) {
      assert.equal(l[0].from, 0);
      assert.equal(l.at(-1)!.to, WINDOW);
      for (let j = 1; j < l.length; j++) assert.equal(l[j].from, l[j - 1].to);
    }
  }
});

test("thread states: behind a lock, faster rendering turns into more waiting", () => {
  const a = result("a", null), b = result("a", "render");
  assert.equal(shown(b.ms), 400);
  assert.equal(shown(a.share.run - b.share.run), 25);
  assert.equal(shown(b.share.lock - a.share.lock), 25);
  assert.equal(shown(result("a", "lock").ms), 135);
});

test("thread states: more CPUs help only the worker that waits for a CPU", () => {
  assert.deepEqual(INCS.filter((i) => helped(i, "cpus")), ["b"]);
  assert.deepEqual(INCS.filter((i) => helped(i, "lock")), ["a"]);
  assert.deepEqual(INCS.filter((i) => helped(i, "upload")), ["c"]);
  assert.deepEqual(INCS.filter((i) => helped(i, "render")), ["b", "d"]);
  assert.ok(Math.abs(result("a", null).cpu - result("c", null).cpu) < 0.01, "the CPU graph cannot tell A from C");
});

test("thread states: twice the workers doubles the wait at a full resource and the output elsewhere", () => {
  for (const i of ["a", "b"] as const) {
    assert.equal(shown(result(i, "workers").ms), 800);
    assert.equal(Math.round(result(i, "workers").perSec), 40);
  }
  assert.equal(Math.round(result("c", "workers").perSec), 80);
  assert.equal(Math.round(result("d", "workers").perSec), 20);
});

test("thread states: the reader's record", () => {
  let s = run(init(), { type: "guess", value: "bit" }, { type: "fix", value: "render" });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", value: "none" }).guess, "bit");
  assert.deepEqual(solved(s), []);
  s = run(s, { type: "look" }, { type: "fix", value: "lock" }, { type: "inc", value: "b" }, { type: "fix", value: "cpus" });
  assert.deepEqual(solved(s), ["a", "b"]);
  assert.deepEqual(s.tries.map((t) => t.looked), [false, true, false]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
