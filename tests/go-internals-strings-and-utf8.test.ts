import { test } from "node:test";
import assert from "node:assert/strict";
import { NAMES, avatar, bytesOf, clusters, heldMB, init, right, runes, step, textBytes, type Action } from "../src/playgrounds/go-internals-strings-and-utf8/model.ts";

const run = (acts: Action[], from = init()) => acts.reduce(step, from);

test("lengths and range offsets match Go 1.25", () => {
  assert.deepEqual(NAMES.map((n) => bytesOf(n).length), [3, 7, 8, 6, 15]);
  assert.deepEqual(NAMES.map((n) => runes(n).length), [3, 6, 7, 2, 7]);
  assert.deepEqual(NAMES.map((n) => clusters(n).length), [3, 6, 6, 2, 5]);
  assert.deepEqual(runes(NAMES[1]).map((r) => r.at), [0, 2, 3, 4, 5, 6]);
  assert.deepEqual(runes(NAMES[4]).slice(0, 3).map((r) => r.at), [0, 4, 7]);
});

test("the encoder agrees with TextEncoder", () => {
  for (const n of NAMES) assert.deepEqual(bytesOf(n), [...new TextEncoder().encode(n.seen.join(""))]);
});

test("a byte is right for ASCII only, a code point fails for names built from several", () => {
  assert.deepEqual(NAMES.map((n) => avatar(n, "byte").ok), [true, false, false, false, false]);
  assert.deepEqual(NAMES.map((n) => avatar(n, "rune").ok), [true, true, false, true, false]);
  const s = run([0, 2, 3, 4].map((i): Action => ({ type: "name", i })));
  assert.deepEqual([right(s, "byte"), right(s, "rune"), right(s, "cluster")], [1, 3, 5]);
});

test("ten kept slices hold ten batches", () => {
  const s = run([{ type: "batches", n: 10 }]);
  assert.equal(textBytes(s), 70);
  assert.equal(heldMB(s), 40);
  assert.ok(s.found.leak && !s.found.freed);
});

test("cloning from now on frees new batches and not the old ones", () => {
  const s = run([{ type: "batches", n: 10 }, { type: "clone", on: true }, { type: "batches", n: 10 }]);
  assert.equal(heldMB(s), 40);
  assert.equal(s.batches.length, 20);
  assert.equal(heldMB(run([{ type: "clone", on: true }, { type: "batches", n: 10 }])), 0);
});

test("a click inside a code point counts, and one outside the string is ignored", () => {
  assert.ok(!run([{ type: "at", i: 0 }]).found.inside);
  assert.ok(run([{ type: "at", i: 1 }]).found.inside);
  assert.equal(run([{ type: "at", i: 7 }]).at, null);
});

test("the drawing holds 30 batches", () => {
  assert.equal(run(Array.from({ length: 5 }, (): Action => ({ type: "batches", n: 10 }))).batches.length, 30);
});
