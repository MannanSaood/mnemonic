import { test } from "node:test";
import assert from "node:assert/strict";
import { free, freeBlocks, init, largest, pages, place, revealed, step, type Action, type State } from "../src/playgrounds/linux-kernel-memory-allocators/model.ts";

const play = (...as: Action[]): State => as.reduce(step, init());

test("kernel memory: eight free pages are of no use when they are single", () => {
  const s = play({ type: "half" }, { type: "ask" }), used = pages(s);
  assert.equal(free(used), 8);
  assert.equal(largest(used), 1);
  assert.equal(s.big, "failed");
});

test("kernel memory: free neighbours join", () => {
  const s = play({ type: "half" }, { type: "rest" }, { type: "ask" });
  assert.deepEqual(freeBlocks(pages(s)), [{ at: 0, size: 16 }]);
  assert.equal(s.big, "ok");
});

test("kernel memory: only aligned neighbours are buddies", () => {
  const used = Array(16).fill(1); used[1] = used[2] = 0; // neighbours, but not buddies
  assert.deepEqual(freeBlocks(used), [{ at: 1, size: 1 }, { at: 2, size: 1 }]);
});

test("kernel memory: a slab keeps room for a large block, and its pages do not come back", () => {
  const before = play({ type: "mode", value: "slab" }), after = step(before, { type: "half" });
  assert.equal(free(pages(before)), 12);
  assert.equal(place(pages(before)), 8);
  assert.equal(free(pages(after)), 12); // half of the objects, the same pages
});

test("kernel memory: playing the scenarios", () => {
  assert.ok(!revealed(play({ type: "guess", value: "fails" }, { type: "half" })));
  assert.ok(revealed(play({ type: "half" }, { type: "ask" })));
});
