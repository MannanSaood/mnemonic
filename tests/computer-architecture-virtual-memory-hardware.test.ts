import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE, address, init, key, pageBytes, split, step,
  type Count, type Layout, type Page, type State,
} from "../src/playgrounds/computer-architecture-virtual-memory-hardware/model.ts";

function second(layout: Layout, page: Page, sessions: Count): State {
  let s = step(init(), { type: "layout", value: layout });
  s = step(s, { type: "page", value: page });
  s = step(s, { type: "sessions", value: sessions });
  return step(step(s, { type: "sweep" }), { type: "sweep" });
}

test("walks: an address splits into four indexes and an offset, and back", () => {
  for (const page of ["4k", "2m"] as Page[]) {
    for (const i of [0, 1, 7, 15]) {
      const a = address("beside", i), { index, offset } = split(a, page);
      assert.equal(index.length, page === "4k" ? 4 : 3);
      assert.ok(index.every((x) => x >= 0 && x < 512));
      assert.equal(index.reduce((n, x) => n * 512 + x, 0) * pageBytes(page) + offset, a);
    }
  }
  assert.equal(BASE % pageBytes("2m"), 0);
});

test("walks: the first sweep loads the headers and learns the way to the last level", () => {
  const s = step(init(), { type: "sweep" });
  assert.deepEqual(s.tally, { reads: 16, walks: 16, tableReads: 19, fromMemory: 16 });
  assert.deepEqual(s.results, {});
});

test("walks: 16 cached headers on 16 pages need 16 walks on every later sweep", () => {
  let s = second("beside", "4k", 16);
  assert.deepEqual(s.tally, { reads: 16, walks: 16, tableReads: 16, fromMemory: 0 });
  s = step(s, { type: "sweep" });
  assert.equal(s.results[key(s)].walks, 16);
});

test("walks: 8 sessions fit in the TLB", () => {
  assert.deepEqual(second("beside", "4k", 8).tally, { reads: 8, walks: 0, tableReads: 0, fromMemory: 0 });
});

test("walks: headers together, or a 2 MB page, need no walk", () => {
  assert.equal(second("together", "4k", 16).tally.walks, 0);
  assert.equal(second("beside", "2m", 16).tally.walks, 0);
  let s = step(step(init(), { type: "page", value: "2m" }), { type: "sweep" });
  assert.deepEqual([s.tally.walks, s.tally.tableReads], [1, 3]);
  s = step(step(init(), { type: "layout", value: "together" }), { type: "sweep" });
  assert.deepEqual([s.tally.walks, s.tally.tableReads], [1, 4]);
});

test("walks: a page pushed out of the TLB needs a walk although its data is cached", () => {
  let s = init();
  for (let i = 0; i < 9; i++) s = step(s, { type: "touch", session: i });
  assert.notEqual(s.last?.evicted, null);
  s = step(s, { type: "touch", session: 0 });
  assert.deepEqual([s.last?.tlbHit, s.last?.cached, s.last?.levelsRead], [false, true, [3]]);
  s = step(s, { type: "touch", session: 0 });
  assert.equal(s.last?.tlbHit, true);
  assert.equal(step(s, { type: "touch", session: 16 }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
