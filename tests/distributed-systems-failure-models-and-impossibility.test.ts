import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMIT, T_MAX, T_MIN, doubles, init, isPaid, payments, play, step, type Action, type State } from "../src/playgrounds/distributed-systems-failure-models-and-impossibility/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("failure models: 30 s on an ordinary day pays the cut-off batch twice", () => {
  const r = run(init(), { type: "run", day: "ordinary" }).run!;
  assert.deepEqual(r.outcomes.map((o) => o.paidAt), [[33], [20], [3, 33]]);
  assert.equal(doubles(r), 1);
});

test("failure models: a short timeout double-pays both live workers, a long one waits on the dead", () => {
  const at = (s: number) => run(init(), { type: "timeout", s }, { type: "run", day: "ordinary" }).run!;
  assert.equal(doubles(at(10)), 2);
  assert.equal(doubles(at(60)), 0);
  assert.equal(at(60).outcomes[0].paidAt[0], 63);
});

test("failure models: when the coordinator gives up it has seen the same thing in all three cases", () => {
  for (const c of ["dead", "slow", "cut"] as const) {
    const o = play(c, "ordinary", 10);
    assert.ok(o.handedOver && (o.report === null || o.report > 10));
  }
});

test("failure models: with no limit on delay every timeout is wrong for both live workers", () => {
  for (let s = T_MIN; s <= T_MAX; s += 5) assert.equal(doubles(run(init(), { type: "timeout", s }, { type: "run", day: "nolimit" }).run!), 2, `${s}`);
});

test("failure models: with a promised limit, waiting that long is always right", () => {
  for (let s = LIMIT; s <= T_MAX; s += 5) {
    const r = run(init(), { type: "timeout", s }, { type: "run", day: "promised" }).run!;
    assert.deepEqual(r.outcomes.map((o) => o.handedOver), [true, false, false]);
  }
  assert.equal(doubles(run(init(), { type: "timeout", s: 10 }, { type: "run", day: "promised" }).run!), 2);
});

test("failure models: delays stop numbered attempts and never make them pay twice", () => {
  let s = init();
  for (let i = 1; i <= 5; i++) {
    s = step(s, { type: "delay" });
    assert.deepEqual(payments(s), { trusting: i, numbered: 0, refused: i });
  }
  assert.deepEqual(s.attempts.map((a) => a.timeout), [30, 60, 120, 240, 480]);
  s = step(s, { type: "through" });
  assert.ok(isPaid(s));
  assert.deepEqual(payments(s), { trusting: 6, numbered: 1, refused: 5 });
  assert.equal(step(s, { type: "delay" }), s, "a paid batch starts no attempt");
});

test("failure models: beaten timeouts are remembered once, slider clamps, reset restores", () => {
  const s = run(init(), { type: "run", day: "nolimit" }, { type: "run", day: "nolimit" }, { type: "timeout", s: 999 }, { type: "run", day: "nolimit" });
  assert.deepEqual(s.beaten, [30, T_MAX]);
  assert.equal(run(s, { type: "timeout", s: 0 }).timeout, T_MIN);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
