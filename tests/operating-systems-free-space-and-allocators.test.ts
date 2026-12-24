import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEAP, SIZES, VERSIONS, init, live, numbers, open, replay, step,
  type Action, type Op, type State, type Version,
} from "../src/playgrounds/operating-systems-free-space-and-allocators/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const small: Action = { type: "start", start: "small" }, mixed: Action = { type: "start", start: "mixed" };
const ask: Action = { type: "alloc", size: 12 };
const to = (version: Version): Action => ({ type: "version", version });

test("cut only: the whole heap is free, and 12 KB does not fit", () => {
  const s = run(init(), small, { type: "freeAll" }, ask);
  assert.deepEqual(s.refusals.cut, { free: 64, largest: 3 });
  assert.match(s.note, /64 KB is free, and the largest free piece is 3 KB/);
});

test("joining handles the same requests", () => {
  const s = run(init(), small, { type: "freeAll" }, ask, to("join"));
  assert.deepEqual(s.served, ["join"]);
  assert.equal(numbers("join", s.ops).refused, 0);
});

test("joining cannot pass a live block: 43 KB free, largest 6", () => {
  const s = run(init(), to("join"), mixed, { type: "freeSize", size: 6 }, ask);
  assert.deepEqual(s.refusals.join, { free: 43, largest: 6 });
  const t = run(s, to("classes"));
  assert.deepEqual(t.served, ["classes"]);
  // the price: requests refused while filling, and unused space inside the slots
  assert.equal(replay("classes", s.ops.slice(0, 14)).refused.length, 4);
  assert.equal(numbers("classes", s.ops.slice(0, 14)).inside, 16);
});

test("size classes: survivors in every page keep it from other sizes", () => {
  const s = run(init(), to("classes"), small);
  assert.equal(replay("classes", s.ops).refused.length, 5);
  assert.equal(numbers("classes", s.ops).inside, 16);
  const t = run(s, { type: "freeOther" }, ask);
  assert.deepEqual(t.refusals.classes, { free: 32, largest: 4 });
});

test("pieces always cover the heap, never overlap, and joined heaps have no free neighbours", () => {
  let x = 5;
  const rnd = (n: number) => { x = (x * 48271) % 2147483647; return x % n; };
  for (let k = 0; k < 60; k++) {
    const ops: Op[] = [];
    for (let i = 1; i < 60; i++) {
      const o = open(ops);
      if (rnd(5) < 2 && o.length) ops.push({ free: o[rnd(o.length)].id });
      else ops.push({ alloc: SIZES[rnd(3)], id: i });
    }
    for (const v of VERSIONS) {
      const { pieces } = replay(v, ops);
      let at = 0;
      for (const p of pieces) { assert.equal(p.at, at); at += p.size; assert.ok(p.id === null || p.want <= p.size); }
      assert.equal(at, HEAP);
      const n = numbers(v, ops);
      assert.equal(n.asked + n.inside + n.free, HEAP);
      if (v === "join") pieces.forEach((p, i) => assert.ok(i === 0 || p.id !== null || pieces[i - 1].id !== null));
    }
  }
});

test("free one block by hand, free twice does nothing, reset clears", () => {
  const s = run(init(), { type: "alloc", size: 3 }, { type: "alloc", size: 6 }, { type: "free", id: 1 });
  assert.deepEqual(live(s).map((p) => p.id), [2]);
  assert.equal(run(s, { type: "free", id: 1 }), s);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
