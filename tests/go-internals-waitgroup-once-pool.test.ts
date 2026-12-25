import { test } from "node:test";
import assert from "node:assert/strict";
import { init, onceView, poolView, step, waitView, wrongFiles, type Action, type Inv, type Who } from "../src/playgrounds/go-internals-waitgroup-once-pool/model.ts";

const run = (acts: Action[], from = init()) => acts.reduce(step, from);
const order = (...who: Who[]) => run(who.map((w): Action => ({ type: "run", who: w })));
const pool = (...who: Inv[]) => run(who.map((w): Action => ({ type: "step", who: w })));

test("Wait first: the counter is still 0, so it returns with nothing stored", () => {
  const s = order("main");
  assert.deepEqual(waitView(s.order, "mistake"), { counter: 0, saved: [], main: "returned", atReturn: 0 });
  assert.deepEqual([waitView(s.order, "fixed").main, waitView(s.order, "fixed").counter], ["waiting", 3]);
  assert.ok(s.found.early);
});

test("Wait in the middle returns with a part, and the fix waits for the rest", () => {
  const s = order("B", "main", "A", "C");
  assert.equal(waitView(s.order, "mistake").atReturn, 1);
  assert.equal(waitView(s.order, "fixed").atReturn, 3);
});

test("the mistake is invisible when main comes last", () => {
  const s = order("A", "B", "C", "main");
  assert.equal(waitView(s.order, "mistake").atReturn, 3);
  assert.ok(!s.found.early);
});

test("a Once that saw a failure keeps failing after the service is back", () => {
  const s = run([{ type: "send" }, { type: "service", up: true }, { type: "send" }, { type: "send" }]);
  assert.deepEqual(onceView(s.sends, "mistake"), { calls: 1, results: [false, false, false], has: "error" });
  assert.deepEqual(onceView(s.sends, "fixed"), { calls: 2, results: [false, true, true], has: "key" });
  assert.ok(s.found.stuck);
});

test("both versions fetch a good key exactly once", () => {
  const s = run([{ type: "service", up: true }, { type: "send" }, { type: "service", up: false }, { type: "send" }]);
  for (const v of ["mistake", "fixed"] as const) assert.deepEqual(onceView(s.sends, v), { calls: 1, results: [true, true], has: "key" });
  assert.ok(!s.found.stuck);
});

test("a buffer put back too early carries the next invoice into this file", () => {
  const s = pool("A", "B", "A", "B");
  const bad = poolView(s.steps, "mistake"), good = poolView(s.steps, "fixed");
  assert.deepEqual([bad.saved, bad.buffers.length], [{ A: "B", B: "B" }, 1]);
  assert.deepEqual([good.saved, good.buffers.length], [{ A: "A", B: "B" }, 2]);
  assert.deepEqual(wrongFiles(bad), ["A"]);
  assert.ok(s.found.mixed);
});

test("one after another, the mistake does no harm and both versions reuse one buffer", () => {
  const s = pool("A", "A", "B", "B", "C", "C");
  assert.ok(s.found.lucky && !s.found.mixed);
  assert.equal(poolView(s.steps, "fixed").buffers.length, 1);
});

test("extra clicks change nothing, and clearing one tab keeps the others", () => {
  assert.equal(pool("A", "A", "A").steps.length, 2);
  assert.equal(order("main", "main").order.length, 1);
  const s = run([{ type: "run", who: "A" }, { type: "tab", tab: "pool" }, { type: "step", who: "A" }, { type: "clear" }]);
  assert.deepEqual([s.order.length, s.steps.length], [1, 0]);
});
