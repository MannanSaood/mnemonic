import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPS, amounts, init, overpaid, step, type Action, type State } from "../src/playgrounds/code-craft-breaking-dependencies/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const RUN: Action = { type: "run" };
const RECORDER: Action = { type: "bank", value: "recorder" };

test("breaking dependencies: untouched, it stops at the bank login and nothing is recorded", () => {
  const s = go(init(), RUN);
  assert.equal(s.last!.stop, "login");
  assert.equal(s.recorded, null);
  assert.deepEqual(s.last!.trace.map((l) => l.ok), [true, true, true, false]);
  assert.equal(go(s, { type: "ship" }), s);
});

test("breaking dependencies: replacing the other four does not help", () => {
  const s = go(init(), ...DEPS.map((dep): Action => ({ type: "pass", dep })), RUN);
  assert.equal(s.last!.stop, "login");
  assert.equal(s.blind, 13);
});

test("breaking dependencies: a recorder for the bank is two lines and one replacement", () => {
  const s = go(init(), RECORDER, RUN);
  assert.equal(s.last!.stop, null);
  assert.equal(s.blind, 2);
  assert.deepEqual(s.recorded, [11_880, 770, 60]);
  assert.equal(overpaid(go(s, { type: "ship" })), 0);
});

test("breaking dependencies: passing nothing gets past the constructor and stops at the first transfer", () => {
  const s = go(init(), { type: "bank", value: "nothing" }, RUN);
  assert.equal(s.last!.stop, "transfer");
  const t = go(s, RECORDER, RUN);
  assert.equal(t.blind, 2, "the class needs the same edit for both");
  assert.equal(t.last!.stop, null);
  assert.equal(go(s, { type: "bank", value: "real" }).blind, 0);
});

test("breaking dependencies: with the test first, the slip goes red and is repaired", () => {
  let s = go(init(), RECORDER, RUN, { type: "pass", dep: "fees" }, RUN);
  assert.equal(s.last!.red, true);
  assert.deepEqual(s.last!.sent, [11_880, 792, 90]);
  assert.equal(go(s, { type: "ship" }), s);
  s = go(s, { type: "repair" }, RUN, { type: "ship" });
  assert.ok(s.shipped && s.caught);
  assert.equal(overpaid(s), 0);
  assert.deepEqual([s.blind, s.watched], [2, 5]);
});

test("breaking dependencies: all five first, the test is green and the payouts are wrong", () => {
  const s = go(init(), { type: "passAll" }, RUN, { type: "ship" });
  assert.equal(s.shipped, true);
  assert.equal(s.last!.red, false);
  assert.equal(s.blind, 15);
  assert.deepEqual(s.recorded, amounts(true));
  assert.equal(overpaid(s), 52);
});

test("breaking dependencies: the bank stays replaced after the first test, and reset starts over", () => {
  const s = go(init(), RECORDER, RUN);
  assert.equal(go(s, { type: "bank", value: "real" }), s);
  assert.equal(go(s, { type: "repair" }), s);
  assert.deepEqual(go(s, { type: "reset" }), init());
});
