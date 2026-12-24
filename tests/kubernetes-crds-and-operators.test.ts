import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, findDb, init, step, strays, type Action, type State } from "../src/playgrounds/kubernetes-crds-and-operators/model.ts";

const play = (...actions: Action[]): State => actions.reduce(step, init());
const good: Action = { type: "set", patch: { stable: true, finalizer: true } };
const settle: Action = { type: "pass", times: 8 };
const crashOrder: Action[] = [{ type: "arm" }, { type: "pass", times: 3 }, { type: "pass" }];

test("random names: one crash during the order gives two databases", () => {
  const s = play(...crashOrder);
  assert.equal(s.cloud.length, 2);
  assert.equal(strays(s).length, 1);
  assert.ok(s.found.twice && !s.found.survived);
});

test("a name made from the UID: the same crash gives one database, and it reaches Ready", () => {
  const s = play(good, ...crashOrder);
  assert.equal(s.crashes, 1);
  assert.equal(s.cloud.length, 1);
  const t = step(s, settle);
  assert.ok(t.shop?.ready && t.found.survived && !t.found.twice);
  assert.equal(t.made, 1);
});

test("a settled operator does nothing, however often it runs", () => {
  const s = play(good, settle);
  const t = [settle, settle, settle].reduce(step, s);
  assert.equal(t.steps, s.steps);
  assert.deepEqual(t.cloud, s.cloud);
  assert.ok(t.found.quiet);
});

test("one pass takes one step", () => {
  let s = play(good);
  for (const kind of ["finalizer", "order", "secret", "status", "none"]) {
    assert.equal(decide(s).kind, kind);
    s = step(s, { type: "pass" });
    assert.equal(s.last, kind);
  }
});

test("several unseen changes are repaired from the present state", () => {
  const s = play(good, settle, { type: "resize" }, { type: "loseSecret" }, { type: "loseDb" }, settle);
  assert.ok(s.shop?.ready && s.secret);
  assert.deepEqual(s.cloud, [{ name: "shop-3f9a", size: 40 }]);
});

test("without a finalizer, deleting the object forgets the database", () => {
  const s = play(settle, { type: "delete" }, settle);
  assert.equal(s.shop, null);
  assert.equal(s.cloud.length, 1);
  assert.ok(s.found.orphan && !s.found.cleaned);
});

test("with a finalizer the database goes first, also if the operator crashes in between", () => {
  const s = play(good, settle, { type: "delete" });
  assert.ok(s.shop?.deleting);
  const t = [{ type: "arm" } as Action, settle, settle].reduce(step, s);
  assert.equal(t.crashes, 1);
  assert.deepEqual([t.shop, t.cloud.length], [null, 0]);
  assert.ok(t.found.cleaned);
});

test("a finalizer cannot clean up what the operator cannot find", () => {
  const s = play({ type: "set", patch: { finalizer: true } }, ...crashOrder, settle, { type: "delete" }, settle);
  assert.equal(s.shop, null);
  assert.equal(s.cloud.length, 1);
});

test("an object created again has a new UID and does not take over the old database", () => {
  const s = play({ type: "set", patch: { stable: true } }, settle, { type: "delete" }, { type: "create" }, settle);
  assert.equal(s.cloud.length, 2);
  assert.notEqual(findDb(s)?.name, "shop-3f9a");
});
