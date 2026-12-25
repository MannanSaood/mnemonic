import { test } from "node:test";
import assert from "node:assert/strict";
import { CONNECTED, COUNTS, DESIGNS, HEAVY_MS, NORMAL, REQUESTS, SPAN, canMove, init, simulate, step, threadsWaiting, type Action, type Heavy, type State } from "../src/playgrounds/operating-systems-threads-and-concurrency-models/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const KINDS: Heavy[] = ["computes", "blocks"];

test("without a statement all designs answer in the normal time", () => {
  for (const d of DESIGNS) {
    const o = simulate(d, "computes", 0, false);
    assert.deepEqual([o.late, o.longest], [0, NORMAL]);
    assert.ok(o.waiting.every((n) => n === 0));
  }
});

test("on an event loop one statement makes most requests late, whether it computes or blocks", () => {
  for (const k of KINDS) {
    const o = simulate("loop", k, 1, false);
    assert.ok(o.late > REQUESTS / 2, String(o.late));
    assert.ok(o.longest > HEAVY_MS);
  }
});

test("without preemption a runtime with two threads survives one and stops at two", () => {
  for (const k of KINDS) {
    assert.equal(simulate("coop", k, 1, false).late, 0);
    assert.ok(simulate("coop", k, 2, false).late > REQUESTS / 2);
  }
});

test("with preemption nobody is late, and a blocking call costs one more thread", () => {
  for (const d of ["threads", "pre"] as const) for (const k of KINDS) for (const c of COUNTS) assert.equal(simulate(d, k, c, false).late, 0);
  assert.equal(simulate("pre", "computes", 2, false).threads, 2);
  assert.equal(simulate("pre", "blocks", 2, false).threads, 4);
});

test("a thread of its own repairs both cooperative designs", () => {
  for (const d of DESIGNS.filter(canMove)) for (const k of KINDS) for (const c of COUNTS) {
    const o = simulate(d, k, c, true);
    assert.equal(o.late, 0);
    assert.equal(o.threads, threadsWaiting(d) + c);
  }
});

test("all work is done exactly once, and a blocking statement uses no core", () => {
  for (const d of DESIGNS) for (const k of KINDS) for (const c of COUNTS) for (const own of canMove(d) ? [false, true] : [false]) {
    const o = simulate(d, k, c, own), cells = o.cores.flat();
    assert.equal(cells.length, 2 * SPAN);
    assert.equal(cells.filter((x) => x === "request").length, REQUESTS * 2);
    assert.equal(cells.filter((x) => x === "heavy").length, k === "computes" ? c * HEAVY_MS : 0);
    if (c) assert.ok(o.heavyEnd !== null);
  }
});

test("waiting requests cost threads in one design only", () => {
  assert.deepEqual(DESIGNS.map(threadsWaiting), [CONNECTED, 1, 2, 2]);
});

test("state: tries, moving, reset", () => {
  const s = run(init(), { type: "guess", guess: "most" }, { type: "count", count: 1 });
  assert.ok(s.seenLoop);
  assert.equal(run(s, { type: "own", own: true }).tried.length, 2);
  assert.equal(run(s, { type: "own", own: true }, { type: "design", design: "pre" }).own, false);
  const p = run(s, { type: "design", design: "threads" });
  assert.equal(step(p, { type: "own", own: true }), p);
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("the numbers that the lesson names", () => {
  assert.equal(simulate("loop", "computes", 1, false).late, 35);
  assert.equal(simulate("coop", "computes", 2, false).late, 34);
  assert.ok(simulate("loop", "computes", 1, false).cores[1].every((c) => c === "idle"));
});
