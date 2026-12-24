import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, PROTOS, STARVED, init, inside, revealed, step, verify, type Action, type Proto, type State } from "../src/playgrounds/concurrency-mutual-exclusion/model.ts";

const T = "concurrency-mutual-exclusion: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const order = (s: State, o: string) => [...o].reduce((n, t) => step(n, { type: "step", t: t as "A" | "B" }), s);
const pick = (p: Proto) => run(init(), { type: "proto", proto: p });

test(T + "busy flag: both look before either sets it, and both get in", () => {
  const s = order(init(), "ABAB");
  assert.equal(s.over, "both");
  assert.deepEqual(s.found.check, ["out"]);
  assert.equal(order(s, "A"), s, "the run is over");
});

test(T + "busy flag: one after the other works", () => {
  const s = order(init(), "AAAABBBB");
  assert.equal(s.over, null);
  assert.equal(s.paid, 2);
});

test(T + "raise then wait: two raised flags jam for good, and that reveals the prediction", () => {
  const s = order(pick("raise"), "AB");
  assert.equal(s.over, "jam");
  assert.equal(ANSWER, "jam");
  assert.ok(revealed(s));
});

test(T + "raise, back off: A keeps getting in while B keeps looking at the wrong moment", () => {
  // B raises while A is inside, looks, lowers, and repeats; A leaves and is back in before B looks.
  let s = order(pick("polite"), "AAB");
  s = step(s, { type: "show", prop: "all" });
  assert.ok(Math.max(s.passed.A, s.passed.B) >= STARVED);
  assert.equal(s.over, null, "it is not jammed: someone keeps getting in");
  assert.deepEqual(s.found.polite, ["all"]);
});

test(T + "Peterson survives the orders that broke the others", () => {
  for (const o of ["ABABABAB", "AABBAABB", "ABBAABBA"]) {
    const s = order(pick("peterson"), o);
    assert.equal(s.over, null, o);
    assert.ok(!(inside("peterson", s.w, "A") && inside("peterson", s.w, "B")));
  }
});

test(T + "exhaustive verdicts match the lesson's table", () => {
  const table = Object.fromEntries(PROTOS.map((p) => [p, Object.values(verify(p).ok)]));
  assert.deepEqual(table, {
    check: [false, true, false],
    raise: [true, false, false],
    polite: [true, true, false],
    peterson: [true, true, true],
    swapped: [false, true, true],
  });
  for (const p of PROTOS) assert.ok(verify(p).states > 10, p);
});

test(T + "every counterexample replays to the failure it claims", () => {
  for (const p of PROTOS) {
    const v = verify(p);
    for (const prop of Object.keys(v.proof) as ("out" | "in" | "all")[]) {
      const s = run(pick(p), { type: "show", prop });
      assert.ok(s.found[p]?.includes(prop), `${p} ${prop}`);
      if (prop === "out") assert.equal(s.over, "both");
      if (prop === "in") assert.equal(s.over, "jam");
    }
  }
});

test(T + "swapping Peterson's first two lines lets both in", () => {
  const s = run(pick("swapped"), { type: "show", prop: "out" });
  assert.equal(s.over, "both");
});

test(T + "check records the protocol once; reset clears everything", () => {
  const s = run(init(), { type: "check" }, { type: "check" });
  assert.deepEqual(s.checked, ["check"]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
