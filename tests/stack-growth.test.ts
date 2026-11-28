import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GUARD, HOT_CALLS, MAX_STACK, STACK_MIN, chainCost, depth, grownSize, init, play, runawayResult, statsAddr, step, used,
} from "../src/playgrounds/stack-growth/model.ts";

test("stack: a goroutine starts on a 2 KB stack with only the root frame", () => {
  const s = init();
  assert.equal(s.size, STACK_MIN);
  assert.equal(depth(s), 0);
  assert.equal(s.m.copies, 0);
});

test("stack: calls that fit above the guard cost nothing; the next one grows the stack to twice the size", () => {
  const fits = play({ type: "call", n: 5 });
  assert.equal(fits.size, 2048);
  assert.equal(fits.m.morestack, 0);
  assert.ok(used(fits) + 160 > fits.size - GUARD, "the sixth frame would cross the guard");
  const grown = step(fits, { type: "call", n: 1 });
  assert.equal(grown.size, 4096);
  assert.equal(grown.m.copies, 1);
  assert.equal(grown.m.bytesCopied, used(fits), "only the used part is copied");
  assert.equal(grown.m.ptrsAdjusted, 5, "each exportThread frame's st pointer is rewritten");
  assert.notEqual(statsAddr(grown), statsAddr(fits), "st has a new address after the move");
});

test("stack: newstack keeps doubling until a big frame fits", () => {
  assert.equal(grownSize(2048, 1000, 100), 4096);
  assert.equal(grownSize(2048, 1000, 5000), 8192);
});

test("stack: growth is amortised, the bytes copied stay below the final stack size", () => {
  for (const n of [10, 100, 600]) {
    const s = play({ type: "call", n });
    assert.equal(depth(s), n);
    assert.ok(s.m.bytesCopied < s.size, `depth ${n}: copied ${s.m.bytesCopied} < size ${s.size}`);
  }
  const deep = chainCost(50_000);
  assert.ok(deep.copied < deep.size);
});

test("stack: the lesson's cost meter numbers", () => {
  assert.deepEqual(
    (({ size, copies }) => ({ size, copies }))(chainCost(50_000)),
    { size: 8 * 1024 * 1024, copies: 12 },
  );
  assert.deepEqual((({ size, copies }) => ({ size, copies }))(chainCost(64)), { size: 16 * 1024, copies: 3 });
});

test("stack: returning never shrinks the stack, a GC with little in use halves it", () => {
  let s = play({ type: "call", n: 200 });
  const big = s.size;
  s = step(s, { type: "ret", n: 200 });
  assert.equal(s.size, big, "returning keeps the size");
  s = step(s, { type: "gc" });
  assert.equal(s.size, big / 2, "one halving per GC");
  assert.equal(s.m.shrinks, 1);
  for (let i = 0; i < 20; i++) s = step(s, { type: "gc" });
  assert.ok(s.size >= STACK_MIN, "never below the minimum");
  assert.equal(s.size, 4096, "256 B in use plus 800 B nosplit room is not under a quarter of 4 KB");
});

test("stack: GC does not shrink a stack that is a quarter or more in use", () => {
  let s = play({ type: "call", n: 200 });
  s = step(s, { type: "ret", n: 20 });
  const before = s.size;
  s = step(s, { type: "gc" });
  assert.equal(s.size, before);
});

test("stack: hot loop at a segment boundary splits on every call, contiguous stacks grow once", () => {
  // depth 5: the segment is nearly full, so the 320-byte writeLine frame never fits.
  const seg = play({ type: "mode", mode: "segmented" }, { type: "call", n: 5 }, { type: "hot" });
  const segRun = seg.hot.at(-1)!;
  assert.equal(segRun.runtimeCalls, HOT_CALLS);
  assert.equal(seg.m.segAllocs, HOT_CALLS);
  assert.equal(seg.m.segFrees, HOT_CALLS);
  assert.equal(seg.m.bytesCopied, 0, "segments never copy");

  const cont = play({ type: "call", n: 5 }, { type: "hot" });
  const contRun = cont.hot.at(-1)!;
  assert.equal(contRun.runtimeCalls, 1);
  assert.ok(contRun.copied > 0 && contRun.copied < 2048);
});

test("stack: segmented hot loop away from the boundary costs nothing", () => {
  const s = play({ type: "mode", mode: "segmented" }, { type: "call", n: 1 }, { type: "hot" });
  assert.equal(s.hot.at(-1)!.runtimeCalls, 0);
});

test("stack: runaway recursion dies at the 1 GB limit, with a 512 MB stack as the last one", () => {
  const r = runawayResult(init());
  assert.equal(r.size, 512 * 1024 * 1024);
  assert.ok(r.size * 2 > MAX_STACK);
  const s = play({ type: "runaway" });
  assert.match(s.crashed!, /exceeds 1000000000-byte limit/);
  assert.equal(step(s, { type: "call", n: 1 }), s, "nothing runs after the crash");
});

test("stack: prediction locks once the first growth happens", () => {
  let s = play({ type: "guess", guess: "extend" });
  assert.equal(s.guess, "extend");
  s = step(s, { type: "call", n: 6 });
  assert.equal(step(s, { type: "guess", guess: "copy" }).guess, "extend");
});

test("stack: switching mode or frame size restarts the goroutine but keeps hot-loop results", () => {
  const s = play({ type: "call", n: 5 }, { type: "hot" }, { type: "mode", mode: "segmented" });
  assert.equal(depth(s), 0);
  assert.equal(s.hot.length, 1);
  const big = step(init(), { type: "frame", size: 1024 });
  const one = step(big, { type: "call", n: 1 });
  assert.equal(one.size, 4096, "a 1 KB frame does not fit in the first 2 KB stack");
});
