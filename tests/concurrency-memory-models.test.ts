import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, ORDERS, RUNS, allowed, count, init, outcome, revealed, step, type Action, type Machine, type Side, type State } from "../src/playgrounds/concurrency-memory-models/model.ts";

const T = "concurrency-memory-models: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const play = (s: State, order: string) => [...order].reduce((n, op) => step(n, { type: "do", op: op as "1" }), s);
const at = (machine: Machine, writer: Side, reader: Side) => count({ machine, writer, reader });

test(T + "plain code on Arm: the flag can land before the fee", () => {
  const s = play(init(), "2ab1");
  assert.equal(s.tally.zero, 1);
  assert.deepEqual(s.zeros, ["2ab1"]);
  assert.equal(ANSWER, "yes");
  assert.ok(revealed(s));
});

test(T + "plain code on Arm: an early read is enough, with the writes in order", () => {
  assert.equal(play(init(), "b12a").tally.zero, 1);
});

test(T + "source order is right or safe", () => {
  assert.equal(outcome("12ab"), "right");
  assert.equal(outcome("ab12"), "wait");
});

test(T + "release alone and acquire alone each leave one bad order; the pair leaves none", () => {
  assert.equal(ORDERS.length, 24);
  assert.deepEqual(at("arm", "plain", "plain"), { possible: 24, zero: 6 });
  assert.deepEqual(at("arm", "sync", "plain"), { possible: 12, zero: 1 });
  assert.deepEqual(at("arm", "plain", "sync"), { possible: 12, zero: 1 });
  assert.deepEqual(at("arm", "sync", "sync"), { possible: 6, zero: 0 });
});

test(T + "x86 hides the bug until the compiler swaps the writes, and release stops the compiler too", () => {
  assert.deepEqual(at("x86", "plain", "plain"), { possible: 6, zero: 0 });
  assert.deepEqual(at("x86swap", "plain", "plain"), { possible: 6, zero: 1 });
  assert.deepEqual(at("x86swap", "sync", "sync"), { possible: 6, zero: 0 });
});

test(T + "with release, the flag is refused until the fee is visible, with the reason", () => {
  const s = run(init(), { type: "set", writer: "sync" }, { type: "do", op: "2" });
  assert.equal(s.order, "");
  assert.match(s.note, /^Release/);
  const r = run(s, { type: "replay", order: "2ab1" });
  assert.equal(r.tally.zero, 0);
  assert.match(r.note, /cannot happen here\. Release/);
});

test(T + "simulated checkouts: plain code charges 0 rarely, the pair never", () => {
  const s = run(init(), { type: "batch" }, { type: "set", writer: "sync", reader: "sync" }, { type: "batch" });
  const [plain, pair] = s.batches;
  assert.ok(plain.zero > 80 && plain.zero < 300, String(plain.zero));
  assert.equal(pair.zero, 0);
  assert.equal(pair.wait + pair.right + pair.zero, RUNS);
  assert.ok(allowed(s, "12ab"));
});

test(T + "reset", () => assert.deepEqual(run(play(init(), "12ab"), { type: "reset" }), init()));
