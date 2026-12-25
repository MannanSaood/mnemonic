import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, step, type Action, type State } from "../src/playgrounds/api-design-api-keys-and-oauth/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const can = (s: State) => result(s).can.filter((c) => c.ok).map((c) => c.id);

test("oauth: a shared key gives the thief all that the shop's programs can do", () => {
  const s = run(init(), { type: "way", value: "key" }, { type: "steal" });
  assert.deepEqual(can(s), ["read", "others", "orders", "refund"]);
  assert.equal(result(s).until, "until somebody notices");
  assert.equal(can(run(s, { type: "way", value: "password" })).length, 5);
});
test("oauth: a small scope without a record check opens every shop", () => {
  const s = run(init(), { type: "steal" });
  assert.deepEqual(can(s), ["read", "others"]);
  assert.ok(s.sawOthers);
});
test("oauth: with the record check one deed is left, for an hour", () => {
  const s = run(init(), { type: "record" }, { type: "steal" });
  assert.deepEqual(can(s), ["read"]);
  assert.match(result(s).until, /1 hour/);
  assert.equal(result(run(s, { type: "scope", value: "invoices:read" })).works, false);
});
