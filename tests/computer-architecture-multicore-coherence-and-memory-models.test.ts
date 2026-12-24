import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LAYOUTS, init, lineCount, published, step,
  type Action, type Layout, type State,
} from "../src/playgrounds/computer-architecture-multicore-coherence-and-memory-models/model.ts";

const run = (l: Layout) => step(step(init(), { type: "layout", value: l }), { type: "run" });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const states = (s: State) => s.machine.caches.map((c) => c.map((l) => l.state).join(""));

test("coherence: neighbours in one line wait on every count when they take turns", () => {
  const s = step(init(), { type: "run" });
  assert.deepEqual([s.counts, s.waits], [40, 40]);
  assert.deepEqual(published(s), [20, 20]);
});

test("coherence: separate lines wait once each", () => {
  const s = run("padded");
  assert.deepEqual([s.counts, s.waits], [40, 2]);
  assert.deepEqual(published(s), [20, 20]);
  assert.deepEqual(states(s), ["MI", "IM", "II"]);
});

test("coherence: one shared counter is not helped by a line of its own", () => {
  const s = run("single");
  assert.equal(s.waits, 40);
  assert.deepEqual(published(s), [40]);
});

test("coherence: counting privately needs the line four times", () => {
  const s = run("batched");
  assert.equal(s.waits, 4);
  assert.deepEqual(published(s), [20, 20]);
});

test("coherence: a write takes the line, a metrics read shares it", () => {
  let s = step(init(), { type: "count", worker: 0 });
  assert.deepEqual(states(s), ["M", "I", "I"]);
  s = step(s, { type: "count", worker: 0 });
  assert.equal(s.waits, 1);
  s = step(s, { type: "metrics" });
  assert.deepEqual(states(s), ["S", "I", "S"]);
  s = step(s, { type: "count", worker: 0 });
  assert.deepEqual(states(s), ["M", "I", "I"]);
  assert.equal(s.waits, 2);
  s = step(s, { type: "count", worker: 1 });
  assert.deepEqual(states(s), ["I", "M", "I"]);
});

test("coherence: at most one owner per line, and no count is ever lost", () => {
  let x = 7;
  const rnd = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor(x / 65536) % n; };
  for (const l of LAYOUTS) {
    let s = step(init(), { type: "layout", value: l });
    for (let i = 0; i < 400; i++) {
      const acts: Action[] = [{ type: "count", worker: 0 }, { type: "count", worker: 1 }, { type: "metrics" }];
      s = step(s, acts[rnd(3)]);
      for (let line = 0; line < lineCount(l); line++) {
        const st = s.machine.caches.map((c) => c[line].state);
        const own = st.filter((v) => v === "M" || v === "E").length;
        assert.ok(own === 0 || (own === 1 && st.filter((v) => v === "I").length === 2));
      }
      assert.equal(sum(published(s)) + sum(s.pending), s.counts);
    }
  }
});

test("coherence: changing the layout clears the machine and keeps the results", () => {
  let s = step(init(), { type: "run" });
  s = step(s, { type: "layout", value: "padded" });
  assert.equal(s.counts, 0);
  assert.equal(s.results.packed?.waits, 40);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
