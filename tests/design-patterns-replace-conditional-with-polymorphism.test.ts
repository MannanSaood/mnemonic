import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, canAdd, cost, init, step, totals, verdict, type Action, type State } from "../src/playgrounds/design-patterns-replace-conditional-with-polymorphism/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const kind: Action = { type: "add", what: "kind" }, op: Action = { type: "add", what: "op" };

test("switch or types: a new kind edits every switch, and one file with types", () => {
  assert.deepEqual(cost(init(), "kind"), { switches: { edited: 3, created: 0 }, types: { edited: 1, created: 1 } });
});

test("switch or types: a new operation is one function with switches, and every type otherwise", () => {
  assert.deepEqual(cost(init(), "op"), { switches: { edited: 0, created: 1 }, types: { edited: 4, created: 0 } });
});

test("switch or types: with a single switch the edits are equal and types add a file", () => {
  const s = init(1), c = cost(s, "kind");
  assert.equal(c.switches.edited, c.types.edited);
  assert.equal(c.types.created - c.switches.created, 1);
  assert.match(verdict(go(s, kind)), /simpler one to read/);
  assert.deepEqual(go(s, kind).holes, []);
});

test("switch or types: a missed switch leaves a hole unless the compiler checks", () => {
  const s = go(init(), kind);
  assert.deepEqual(s.holes, ["credit:refund"]);
  assert.deepEqual(go(s, { type: "fix" }).holes, []);
  const c = go(init(), { type: "miss", value: "compiler" }, kind);
  assert.deepEqual(c.holes, []);
  assert.equal(c.history[0].missed, "refund");
});

test("switch or types: guided runs, kinds favour types and operations favour switches", () => {
  const kinds = go(init(), kind, kind, kind), ops = go(init(), op, op, op);
  assert.deepEqual([totals(kinds).switches.edited, totals(kinds).types.edited], [9, 3]);
  assert.match(verdict(kinds), /new kinds/);
  assert.deepEqual([totals(ops).switches.edited, totals(ops).types.edited], [0, 12]);
  assert.match(verdict(ops), /new questions/);
});

test("switch or types: a mixed run adds up from both", () => {
  const t = totals(go(init(), kind, op, kind));
  assert.deepEqual(t, { kinds: 2, ops: 1, switches: { edited: 7, created: 1 }, types: { edited: 7, created: 2 } });
});

test("switch or types: the lists end, a new start keeps the compiler setting, reset does not", () => {
  const s = go(init(), kind, kind, kind);
  assert.equal(s.kinds, KINDS.length);
  assert.equal(canAdd(s, "kind"), false);
  assert.equal(go(s, kind), s);
  const one = go(s, { type: "miss", value: "compiler" }, { type: "start", ops: 1 });
  assert.deepEqual([one.ops, one.kinds, one.miss, one.history.length], [1, 3, "compiler", 0]);
  assert.deepEqual(go(one, { type: "reset" }), init());
});
