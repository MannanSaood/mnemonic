import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CACHE, SCATTER, SHOWN, SIZES, SLOTS, before, compare, init, lineLoads, slotOf, step, summary, time,
  type Action, type State,
} from "../src/playgrounds/algorithms-arrays-and-linked-lists/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const ran = (...a: Action[]) => run(init(), { type: "run" }, ...a);

test("lists: the default insert is about 25x slower in the list", () => {
  const r = compare(init());
  assert.equal(before(init()), 25_000);
  assert.equal(r.array.changed, 25_000);
  assert.equal(r.list.changed, 4);
  assert.equal(r.winner, "array");
  assert.ok(r.ratio > 24 && r.ratio < 26, String(r.ratio));
  assert.equal(time(r.array.ns), "100 µs");
  assert.equal(time(r.list.ns), "2.5 ms");
  assert.ok(r.list.findNs / r.list.ns > 0.99);
});

test("lists: nodes allocated in order close the gap", () => {
  const s = ran({ type: "layout", layout: "inorder" });
  const r = compare(s);
  assert.equal(r.winner, "tie");
  assert.equal(time(r.list.ns), "100 µs", "25 times less than the scattered walk");
  assert.ok(s.done.layout);
});

test("lists: holding the node makes the list win by over 100x", () => {
  const s = ran({ type: "find", find: "held" });
  const r = compare(s);
  assert.equal(r.winner, "list");
  assert.ok(r.ratio > 200);
  assert.equal(r.list.looked, 0);
  assert.ok(s.done.held && !s.done.payload);
  assert.match(summary(s), /already held the node/);
});

test("lists: 1 KiB inline payloads make the list win although it walks", () => {
  const s = ran({ type: "payload", payload: "inline" });
  const r = compare(s);
  assert.equal(r.winner, "list");
  assert.equal(time(r.array.ns), "5.7 ms");
  assert.equal(time(r.list.ns), "2.5 ms");
  assert.ok(s.done.payload && !s.done.held);
});

test("lists: binary search helps only the array", () => {
  const scan = compare(init()), best = compare(ran({ type: "find", find: "best" }));
  assert.equal(best.array.looked, 16);
  assert.ok(best.array.ns < scan.array.ns);
  assert.equal(best.list.ns, scan.list.ns);
  assert.equal(time(best.array.ns), "52 µs");
});

test("lists: small schedules fit in the cache and the gap shrinks", () => {
  const small = compare(ran({ type: "size", n: 1_000 })), big = compare(init());
  assert.ok(small.list.cached && small.array.cached && !big.list.cached);
  assert.ok(small.ratio < big.ratio / 4 && small.winner === "array");
  assert.ok(1_000 * 32 <= CACHE);
});

test("lists: at the front the list wins, at the end the array shifts nothing", () => {
  assert.equal(compare(ran({ type: "at", at: 0 })).winner, "list");
  const end = compare(ran({ type: "at", at: SHOWN }));
  assert.equal(end.array.changed, 0);
  assert.equal(end.winner, "array");
  assert.ok(!ran({ type: "at", at: 0 }).done.payload, "the front needs no walk, so it does not count");
});

test("lists: the picture is a valid scattered layout", () => {
  assert.equal(new Set(SCATTER).size, SHOWN);
  assert.ok(SCATTER.every((s) => s >= 0 && s < SLOTS));
  assert.equal(slotOf(5, "inorder"), 5);
  assert.equal(lineLoads(12, "inorder"), 6);
  assert.ok(lineLoads(12, "scattered") >= 11);
});

test("lists: guards, reset and every summary", () => {
  const s = run(init(), { type: "predict", value: "list" }, { type: "run" }, { type: "predict", value: "array" });
  assert.equal(s.prediction, "list", "locked after the run");
  assert.equal(step(s, { type: "size", n: 7 }).n, s.n);
  assert.equal(step(s, { type: "at", at: 99 }).at, SHOWN);
  assert.deepEqual(step(s, { type: "reset" }), init());
  for (const n of SIZES) for (const at of [0, 1, 12, 24]) for (const find of ["scan", "best", "held"] as const)
    for (const layout of ["scattered", "inorder"] as const) for (const payload of ["small", "inline"] as const) {
      const t = summary({ ...init(), n, at, find, layout, payload });
      assert.ok(!/NaN|undefined|Infinity/.test(t), t);
    }
});
