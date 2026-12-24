import { test } from "node:test";
import assert from "node:assert/strict";
import { CUTTABLE, broken, count, init, kb, needed, reachable, step, type Action, type EdgeId, type State } from "../src/playgrounds/compilers-garbage-collection/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const cut = (edge: EdgeId): Action => ({ type: "cut", edge });
const end: Action = { type: "end" }, collect: Action = { type: "collect" }, counting: Action = { type: "mode", mode: "counting" };

test("gc: one log entry keeps the whole order graph after the script has ended", () => {
  const s = go(init(), end, collect);
  assert.equal(kb(s.heap.live), 44026);
  assert.equal(kb(needed(s.heap)), 4021);
  assert.equal(s.visits, 6);
  assert.equal(s.goals.leak, true);
  assert.deepEqual(s.results.tracing, { left: 44026, waste: 40005, cut: 0 });
});

test("gc: cutting entry.order lets mark-sweep free the cycle and the invoice", () => {
  const s = go(init(), end, collect, cut("entry-order"));
  assert.equal(kb(s.heap.live), 44026); // nothing happens before the collector runs
  const t = go(s, collect);
  assert.deepEqual(t.heap.live, ["settings", "template", "entry"]);
  assert.equal(t.goals.clean, true);
});

test("gc: counting strands the same cycle", () => {
  const s = go(init(), counting, end, cut("entry-order"));
  assert.equal(count(s.heap, "order"), 1);
  assert.ok(!reachable(s.heap).includes("order"));
  assert.equal(kb(s.heap.live), 44026);
  assert.equal(s.goals.cycle, true);
  assert.equal(go(s, collect), s); // there is no collector to run
  const t = go(s, cut("customer-order"));
  assert.deepEqual(t.heap.live, ["settings", "template", "entry"]);
  assert.deepEqual(t.freed, ["order", "customer", "invoice"]);
});

test("gc: without a cycle, counting frees everything at the last release", () => {
  const s = go(init(), counting, cut("customer-order"), cut("entry-order"));
  assert.equal(s.heap.live.length, 6);
  assert.deepEqual(go(s, end).heap.live, ["settings", "template", "entry"]);
});

test("gc: a collector that forgets the stack frees what the script still uses", () => {
  const s = go(init(), { type: "stack" }, collect);
  assert.equal(broken(s), false); // the log entry happens to keep the order
  const t = go(s, cut("entry-order"), collect);
  assert.equal(broken(t), true);
  assert.equal(t.goals.early, true);
  assert.equal(broken(go(init(), cut("entry-order"), collect)), false);
});

test("gc: marking step by step ends in the same heap as a full collection", () => {
  let s = go(init(), end, cut("entry-order"), { type: "scan" });
  assert.equal(go(s, cut("keeps-entry")), s); // the graph holds still while marking
  while (s.mark) s = step(s, { type: "scan" });
  assert.deepEqual(s, go(init(), end, cut("entry-order"), collect));
});

test("gc: mark-sweep always leaves exactly the reachable objects", () => {
  for (let bits = 0; bits < 1 << CUTTABLE.length; bits++) {
    const cuts = CUTTABLE.filter((_, i) => bits & (1 << i)).map(cut);
    for (const first of [[], [end]] as Action[][]) {
      const s = go(init(), ...first, ...cuts, collect);
      assert.deepEqual(s.heap.live, reachable(s.heap));
      const c = go(init(), counting, ...first, ...cuts);
      assert.ok(reachable(c.heap).every((x) => c.heap.live.includes(x)));
      assert.equal(broken(s) || broken(c), false);
    }
  }
});
