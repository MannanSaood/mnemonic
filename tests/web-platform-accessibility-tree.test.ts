import { test } from "node:test";
import assert from "node:assert/strict";
import { PARTS, errors, init, lines, step, tasks, type State } from "../src/playgrounds/web-platform-accessibility-tree/model.ts";

const all = (at: number): State => PARTS.reduce((s, part) => step(s, { type: "pick", part, at }), init());

test("accessibility-tree: without names the listener hears roles only", () => {
  assert.deepEqual(lines(init()).map((l) => l.name), ["Printer paper", "", "1", "", ""]);
  assert.equal(errors(init()).length, 4);
  assert.equal(tasks(init()).length, 0);
});

test("accessibility-tree: useless names silence the checker and help nobody", () => {
  assert.deepEqual([errors(all(1)).length, tasks(all(1)).length], [0, 0]);
});

test("accessibility-tree: good names look the same to the checker", () => {
  assert.deepEqual([errors(all(2)).length, tasks(all(2)).length], [0, 4]);
  assert.equal(lines(all(2))[3].name, "Add to cart");
  assert.equal(lines(all(2))[2].name, "Number of packs, 1");
});

test("accessibility-tree: the checks of the reader are remembered", () => {
  let s = step(all(1), { type: "check" });
  s = step(PARTS.reduce((x, part) => step(x, { type: "pick", part, at: 2 }), s), { type: "check" });
  assert.deepEqual(s.runs, [{ errors: 0, tasks: 0 }, { errors: 0, tasks: 4 }]);
  assert.equal(step(s, { type: "predict", value: "none" }).prediction, null, "too late to predict");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
