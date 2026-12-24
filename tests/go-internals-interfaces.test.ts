import { test } from "node:test";
import assert from "node:assert/strict";
import { asserts, call, init, isNil, pack, results, step, wrongly, type Action, type State } from "../src/playgrounds/go-internals-interfaces/model.ts";

const run = (acts: Action[], from: State = init()) => acts.reduce(step, from);

test("an interface is nil only when the type word is empty", () => {
  assert.ok(isNil(pack("nil")));
  for (const v of ["nilptr", "ptr", "other"] as const) assert.ok(!isNil(pack(v)));
  assert.equal(pack("nilptr").data, null);
});

test("an assertion looks at the type and succeeds on a nil pointer", () => {
  assert.deepEqual((["nil", "nilptr", "ptr", "other"] as const).map((v) => asserts(pack(v))), [false, true, true, false]);
});

test("a call on a nil pointer reaches the method, a call on a nil interface does not", () => {
  assert.equal(call(pack("nil")).path[0], "type word 0");
  const c = call(pack("nilptr"));
  assert.ok(!c.ok && c.path.includes("(*ValidationError).Error"));
  assert.ok(call(pack("ptr")).ok && call(pack("other")).ok);
  assert.ok(run([{ type: "store", value: "nilptr" }, { type: "call" }]).found.panic);
  assert.ok(!run([{ type: "call" }]).found.panic);
});

test("before the change the batch is right", () => {
  const s = init();
  assert.equal(wrongly(s), 0);
  assert.deepEqual(results(s).filter((r) => r.rejected).map((r) => r.id), [103]);
});

test("after the change every good order is rejected", () => {
  const s = run([{ type: "version", version: "changed" }]);
  assert.equal(wrongly(s), 5);
  assert.ok(results(s).every((r) => r.rejected) && s.found.all);
});

test("returning a plain nil fixes it and bad orders are still caught", () => {
  const s = run([{ type: "version", version: "fixed" }]);
  assert.equal(wrongly(s), 0);
  assert.equal(results(s).filter((r) => r.rejected).length, 1);
  assert.ok(s.found.fixed);
});

test("orders toggle between a good and a bad amount, and reset restores them", () => {
  const s = run([{ type: "toggle", id: 101 }, { type: "toggle", id: 103 }]);
  assert.deepEqual([s.orders[0].amount, s.orders[2].amount], [0, 75]);
  assert.equal(step(s, { type: "toggle", id: 101 }).orders[0].amount, 40);
  assert.deepEqual(run([{ type: "reset" }], s), init());
});
