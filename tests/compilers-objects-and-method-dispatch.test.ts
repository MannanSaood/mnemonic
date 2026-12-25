import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMIT, call, init, step, type Action, type State } from "../src/playgrounds/compilers-objects-and-method-dispatch/model.ts";

const all = { Retry: true, Payment: true };
const owners = (...a: Parameters<typeof call>) => call(...a).frames.map((f) => f.owner);
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("dispatch: super from the object's class loops with three levels", () => {
  const r = call(all, "Payment", "object", "chain");
  assert.equal(r.full, true);
  assert.equal(r.frames.length, LIMIT);
  assert.deepEqual(new Set(r.frames.slice(1).map((f) => f.owner)), new Set(["Retry"]));
});

test("dispatch: the wrong rule is right with two levels", () => {
  assert.deepEqual(owners(all, "Retry", "object", "chain"), ["Retry", "Handler"]);
  assert.deepEqual(owners({ Retry: false, Payment: true }, "Payment", "object", "chain"), ["Payment", "Handler"]);
});

test("dispatch: super from the owner runs each method once", () => {
  for (const t of ["chain", "copied"] as const) assert.deepEqual(owners(all, "Payment", "owner", t), ["Payment", "Retry", "Handler"]);
});

test("dispatch: copied tables find the same method in one step", () => {
  const none = { Retry: false, Payment: false };
  assert.equal(call(none, "Payment", "owner", "chain").looks, 3);
  assert.equal(call(none, "Payment", "owner", "copied").looks, 1);
  assert.deepEqual(owners(none, "Payment", "owner", "copied"), ["Handler"]);
});

test("dispatch: guided scenarios reach their goals", () => {
  let s = play(init(), { type: "call" });
  assert.equal(s.goals.loop, true);
  s = play(s, { type: "object", object: "Retry" }, { type: "call" });
  assert.equal(s.goals.lucky, true);
  s = play(s, { type: "object", object: "Payment" }, { type: "rule", rule: "owner" }, { type: "call" });
  assert.equal(s.goals.fixed, true);
  s = play(s, { type: "define", cls: "Retry" }, { type: "define", cls: "Payment" }, { type: "call" }, { type: "tables", tables: "copied" }, { type: "call" });
  assert.equal(s.goals.flat, true);
  assert.equal(s.good, 3);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
