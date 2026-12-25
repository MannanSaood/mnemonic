import { test } from "node:test";
import assert from "node:assert/strict";
import { broken, equal, init, step, type Action, type Mode } from "../src/playgrounds/delivery-and-cloud-gitops/model.ts";
const play = (mode: Mode, ...types: Action["type"][]) => types.reduce((s, type) => step(s, { type } as Action), init(mode));

test("pull undoes a change by hand, push lets it stay unseen", () => {
  const pull = play("pull", "handScale", "wait");
  assert.equal(pull.cluster.copies, 3); assert.equal(pull.undone, 1);
  const push = play("push", "handScale", "wait", "wait");
  assert.equal(push.cluster.copies, 8); assert.equal(equal(push), false); assert.equal(push.explained, 0);
});
test("a rollback by hand does not last with pull, a revert does", () => {
  const hand = play("pull", "release", "wait", "handBack", "wait");
  assert.equal(broken(hand), true);
  const revert = play("pull", "release", "wait", "revert", "wait");
  assert.equal(broken(revert), false); assert.equal(revert.changes, revert.explained);
});
test("with push both rollbacks work, and only the revert is on record", () => {
  const hand = play("push", "release", "handBack");
  assert.equal(broken(hand), false); assert.equal(equal(hand), false); assert.equal(hand.changes - hand.explained, 1);
  const revert = play("push", "release", "revert");
  assert.equal(broken(revert), false); assert.equal(equal(revert), true);
});
test("a commit to 8 copies lasts, and a push release overwrites a hand change", () => {
  assert.equal(play("pull", "scaleInGit", "wait", "wait").cluster.copies, 8);
  assert.equal(play("push", "handScale", "release").cluster.copies, 3);
});
test("only the pushing pipeline holds a key", () => {
  assert.equal(play("push", "steal").stolen, "push"); assert.match(play("pull", "steal").log[0].text, /no key/);
});
