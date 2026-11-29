import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  FIXED, MAX_DEPTH, SHIPPED, START, TESTS, apply, explore, holds, inductive, init, key, runTests, step, universe,
  type Action, type Guards, type State,
} from "../src/playgrounds/state-machines-and-invariants/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const REFUND_FIXED: Guards = { refund: "fixed", cancel: "shipped" };
const events = (g: Guards, inv: Parameters<typeof explore>[1]) => explore(g, inv).violation?.path.map((p) => p.event);

t("state machines: every lifecycle test passes on the shipped service", () => {
  for (const inv of ["money", "cap", "total", "strong"] as const) {
    const r = runTests(SHIPPED, inv);
    assert.equal(r.passed, TESTS.length, inv);
  }
  const r = runTests(SHIPPED, "money");
  assert.equal(r.visited.size, 8);
  assert.ok(!r.visited.has("captured:50:100"), "no test reaches the bad state");
});

t("state machines: the checker finds a four-event retry that refunds twice", () => {
  const x = explore(SHIPPED, "money");
  assert.deepEqual(events(SHIPPED, "money"), ["authorise", "capture50", "refund50", "refund50"]);
  const end = x.violation!.path.at(-1)!.s;
  assert.deepEqual(end, { status: "captured", captured: 50, refunded: 100 });
  assert.equal(holds("money", end), false);
  // Breadth-first: no shorter run breaks it.
  for (const [, n] of x.nodes) if (n.depth < 4) assert.ok(holds("money", n.s));
});

t("state machines: fixing the refund guard exposes the cancel bug", () => {
  assert.deepEqual(events(REFUND_FIXED, "money"), ["authorise", "capture50", "refund50", "cancel"]);
  const end = explore(REFUND_FIXED, "money").violation!.path.at(-1)!.s;
  assert.deepEqual(end, { status: "cancelled", captured: 50, refunded: 100 });
  // The tests still pass with only the refund guard fixed.
  assert.equal(runTests(REFUND_FIXED, "money").passed, TESTS.length);
});

t("state machines: the fixed service has 10 reachable states, all safe, and the invariant is inductive", () => {
  const x = explore(FIXED, "money");
  assert.equal(x.violation, null);
  assert.equal(x.bounded, false);
  assert.equal(x.nodes.size, 10);
  for (const [, n] of x.nodes) assert.ok(holds("strong", n.s));
  const ind = inductive(FIXED, "money");
  assert.ok(ind.base);
  assert.equal(ind.fail, null);
  assert.equal(universe().length, 100);
});

t("state machines: a guard that is wrong shows up as a reachable one-step failure", () => {
  const ind = inductive(SHIPPED, "money");
  assert.ok(ind.fail);
  assert.equal(ind.fail!.reachable, true);
  assert.equal(key(ind.fail!.from), "captured:50:50");
});

t("state machines: true in every reachable state but not inductive, until strengthened", () => {
  assert.equal(explore(FIXED, "total").violation, null);
  const ind = inductive(FIXED, "total");
  assert.ok(ind.fail);
  assert.equal(ind.fail!.reachable, false, "the breaking step starts from an unreachable state");
  assert.equal(inductive(FIXED, "strong").fail, null);
});

t("state machines: an infinite state space stops the search, the one-step proof still works", () => {
  const x = explore(SHIPPED, "cap");
  assert.equal(x.violation, null);
  assert.equal(x.bounded, true);
  assert.equal(x.layers.length, MAX_DEPTH + 1);
  assert.equal(inductive(SHIPPED, "cap").fail, null);
});

t("state machines: guards refuse what the machine does not allow", () => {
  assert.equal(apply(FIXED, START, "capture50"), null, "no capture before authorisation");
  const cancelled = { status: "cancelled" as const, captured: 0, refunded: 0 };
  for (const e of ["capture50", "refund50", "cancel", "authorise"] as const) assert.equal(apply(SHIPPED, cancelled, e), null);
  assert.equal(apply(SHIPPED, { status: "captured", captured: 100, refunded: 0 }, "capture50"), null);
});

t("state machines: the guided path plays out and the challenges tick", () => {
  let s = play(init(), { type: "predict", value: "short" }, { type: "tests" });
  assert.ok(s.done.tests);
  s = play(s, { type: "layer" }, { type: "layer" });
  assert.equal(s.sawViolation, false, "not revealed before the search reaches it");
  s = play(s, { type: "all" });
  assert.ok(s.sawViolation && s.done.findRun);
  s = play(s, { type: "toggle", line: "refund" });
  assert.equal(s.shown, 0);
  s = play(s, { type: "all" });
  assert.ok(s.done.second);
  s = play(s, { type: "toggle", line: "cancel" }, { type: "all" });
  assert.ok(s.done.prove);
  assert.equal(s.done.notInductive, false);
  s = play(s, { type: "inv", inv: "total" }, { type: "all" });
  assert.ok(s.done.notInductive);
  assert.equal(play(s, { type: "predict", value: "no" }).prediction, "short");
  assert.deepEqual(play(s, { type: "reset" }), init());
});
