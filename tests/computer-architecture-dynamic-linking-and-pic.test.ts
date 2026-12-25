import { test } from "node:test";
import assert from "node:assert/strict";
import { init, step, type Action, type Func, type State } from "../src/playgrounds/computer-architecture-dynamic-linking-and-pic/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const call = (s: State, func: Func): State => { let x = step(s, { type: "call", func }); while (x.trip && !x.trip.done) x = step(x, { type: "next" }); return x; };
const start: Action = { type: "start" };

test("dynamic linking: the first call looks the name up, the second does not", () => {
  let s = call(play(init(), start), "fee_minor");
  assert.deepEqual([s.lookups, s.trip!.steps.length, s.slots.fee_minor.lib], [1, 5, "libpay.so"]);
  assert.equal(s.goals.twice, false);
  s = call(s, "fee_minor");
  assert.deepEqual([s.lookups, s.trip!.steps.length], [1, 3]);
  assert.equal(s.goals.twice, true);
  assert.equal(s.slots.tax_minor.lib, null);
});

test("dynamic linking: a missing function ends a lazy program at the call", () => {
  let s = play(init(), { type: "set", config: { version: "2.0" } }, start);
  s = call(s, "fee_minor");
  assert.equal(s.status, "running");
  s = call(s, "round_up");
  assert.equal(s.status, "crashed");
  assert.equal(s.goals.late, true);
  assert.equal(call(s, "fee_minor"), s);
});

test("dynamic linking: binding at start refuses to run, or locks the table", () => {
  const bad = play(init(), { type: "set", config: { version: "2.0", bind: "now" } }, start);
  assert.equal(bad.status, "refused");
  assert.match(bad.message, /round_up/);
  const good = play(init(), { type: "set", config: { bind: "now" } }, start);
  assert.deepEqual([good.status, good.locked, good.lookups], ["running", true, 3]);
  assert.equal(call(good, "round_up").trip!.steps.length, 3);
});

test("dynamic linking: a library in front takes the call", () => {
  const s = play(init(), { type: "set", config: { trace: true } }, start);
  assert.equal(call(s, "fee_minor").slots.fee_minor.lib, "libtrace.so");
  assert.equal(call(s, "fee_minor").goals.trace, true);
  assert.equal(call(s, "tax_minor").slots.tax_minor.lib, "libpay.so");
});

test("dynamic linking: guided scenarios reach their goals", () => {
  let s = call(call(play(init(), start), "fee_minor"), "fee_minor");
  s = call(play(s, { type: "set", config: { version: "2.0" } }, start), "round_up");
  s = play(s, { type: "set", config: { bind: "now" } }, start);
  s = call(play(s, { type: "set", config: { bind: "lazy", trace: true } }, start), "fee_minor");
  assert.deepEqual(s.goals, { twice: true, late: true, early: true, trace: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
