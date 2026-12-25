import { test } from "node:test";
import assert from "node:assert/strict";
import { BEST, MEANING, WORDS, final, init, merged, placeOf, places, step, sum } from "../src/playgrounds/ai-engineering-hybrid-search-and-reranking/model.ts";

test("hybrid: merging by place lifts the passage that is in both lists", () => {
  assert.equal(placeOf(WORDS), 3);
  assert.equal(placeOf(MEANING), 4);
  assert.equal(placeOf(places([WORDS, MEANING], 60)), 2);
});

test("hybrid: the score follows the formula", () => {
  const a = places([WORDS, MEANING], 60).find((h) => h.id === BEST)!;
  assert.ok(Math.abs(a.score - (1 / 63 + 1 / 64)) < 1e-12);
});

test("hybrid: added scores keep the order of the word search", () => {
  assert.deepEqual(sum([WORDS, MEANING]).slice(0, 4).map((h) => h.id), WORDS.slice(0, 4).map((h) => h.id));
});

test("hybrid: a reranker cannot find what it does not get", () => {
  assert.equal(placeOf(final({ merge: "meaning", k: 60, depth: 3 })), 4);
  assert.equal(placeOf(final({ merge: "meaning", k: 60, depth: 5 })), 1);
  assert.equal(placeOf(final({ merge: "places", k: 60, depth: 3 })), 1);
});

test("hybrid: reranking changes the order and loses nothing", () => {
  const s = { merge: "places", k: 60, depth: 5 } as const;
  assert.deepEqual(final(s).map((h) => h.id).sort(), merged(s).map((h) => h.id).sort());
});

test("hybrid: times stay in a sane range", () => {
  assert.equal(step(init(), { type: "ms", ms: 9999 }).ms, 500);
  assert.equal(step(init(), { type: "ms", ms: Number.NaN }).ms, 8);
});
