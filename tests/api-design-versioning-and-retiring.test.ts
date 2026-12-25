import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, can, init, result, step, type Move } from "../src/playgrounds/api-design-versioning-and-retiring/model.ts";
const plan = (...m: Move[]) => m.reduce((s, move) => step(s, { type: "do", move }), init());

test("retiring: forty clients in four groups", () => {
  const n = (k: string) => KINDS.filter((x) => x === k).length;
  assert.deepEqual([n("mail"), n("header"), n("failure"), n("person")], [12, 8, 14, 6]);
});
test("retiring: one mail moves 12, and switching off breaks 28", () => {
  assert.deepEqual([result(plan("mail", "off")).moved, result(plan("mail", "off")).broken], [12, 28]);
});
test("retiring: two failures move those that no message reached", () => {
  const s = plan("mail", "headers", "brownout", "brownout");
  assert.equal(s.left.length, 6);
  assert.equal(result(s).angry, 0);
  assert.ok(result(plan("brownout")).angry > 0);
});
test("retiring: letters need names first, and then nobody is left", () => {
  assert.equal(can(plan("mail"), "write"), false);
  const s = plan("mail", "headers", "brownout", "count", "write", "write");
  assert.equal(s.left.length, 0);
  assert.equal(result(step(s, { type: "do", move: "off" })).broken, 0);
});
