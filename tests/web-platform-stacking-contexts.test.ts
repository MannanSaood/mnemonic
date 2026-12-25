import { test } from "node:test";
import assert from "node:assert/strict";
import { MENU_LEVELS, front, init, paint, step, tree, type Action, type State } from "../src/playgrounds/web-platform-stacking-contexts/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("stacking: no number brings the menu out of the card", () => {
  let s = init();
  for (const z of MENU_LEVELS) { s = step(s, { type: "menuZ", z }); assert.equal(front(s), "total"); }
  assert.deepEqual(paint(tree(s)), ["page", "card", "menu", "total"]);
  assert.equal(s.numbers, 4);
});

test("stacking: without the transform the numbers are compared directly", () => {
  const s = run(init(), { type: "transform" });
  assert.equal(front(s), "menu");
  assert.deepEqual(s.ways, ["transform"]);
  assert.equal(front(run(s, { type: "menuZ", z: 1 })), "total", "1 is still below 2");
});

test("stacking: an invisible opacity change starts a context again", () => {
  const s = run(init(), { type: "transform" }, { type: "opacity" });
  assert.equal(front(s), "total");
  assert.equal(front(run(s, { type: "top" })), "menu");
});

test("stacking: raising the card takes everything with it", () => {
  assert.equal(front(run(init(), { type: "cardZ", z: 1 })), "total");
  const s = run(init(), { type: "cardZ", z: 3 });
  assert.equal(front(s), "menu");
  assert.deepEqual(paint(tree(s)), ["page", "total", "card", "menu"]);
  assert.deepEqual(s.ways, ["raise"]);
});

test("stacking: three ways are remembered once, and reset starts over", () => {
  const s = run(init(), { type: "transform" }, { type: "transform" }, { type: "cardZ", z: 3 }, { type: "cardZ", z: "auto" }, { type: "top" }, { type: "top" }, { type: "top" });
  assert.deepEqual(s.ways, ["transform", "raise", "top"]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
