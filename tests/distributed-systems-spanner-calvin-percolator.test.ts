import { test } from "node:test";
import assert from "node:assert/strict";
import { DISTANCES, ERRORS, PAIRS, challengeDone, init, pair, simulate, step, type Action, type State } from "../src/playgrounds/distributed-systems-spanner-calvin-percolator/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("order: plain clocks get some pairs wrong, and more when the clocks are worse", () => {
  const w = ERRORS.map((e) => simulate("clock", e, 90).wrong);
  assert.equal(w[0], 0);
  assert.ok(w[1] > 0 && w[1] < PAIRS / 2 && w[2] > w[1]);
});

test("order: waiting, a counter and agreeing first never get a pair wrong", () => {
  for (const m of ["wait", "counter", "order"] as const) for (const e of ERRORS) for (const d of DISTANCES) {
    const r = simulate(m, e, d);
    assert.equal(r.wrong, 0);
    assert.ok(!r.worst.wrong);
  }
});

test("order: the wait is twice the clock error, or hidden in the save", () => {
  assert.equal(simulate("wait", 7, 90).latency.toFixed(6), "14.000000");
  assert.equal(simulate("wait", 50, 90).latency.toFixed(6), "100.000000");
  assert.equal(simulate("wait", 1, 90).latency, 5);
});

test("order: the counter costs two trips, agreeing first about one", () => {
  assert.equal(pair("counter", 0, 0, 7, 90).first.done, 185);
  assert.ok(Math.abs(simulate("order", 7, 90).latency - 95) < 1);
});

test("order: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "no" }, { type: "run" });
  assert.ok(s.revealed && simulate(s.method, s.error, s.distance).wrong > 0);
  s = run(s, { type: "method", method: "wait" });
  assert.ok(challengeDone(s, "right") && !challengeDone(s, "bad"));
  s = run(s, { type: "error", error: 50 }, { type: "distance", distance: 2 }, { type: "method", method: "counter" });
  assert.ok(challengeDone(s, "bad") && challengeDone(s, "counter"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
