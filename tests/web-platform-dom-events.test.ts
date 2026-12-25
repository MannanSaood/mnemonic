import { test } from "node:test";
import assert from "node:assert/strict";
import { init, outcome, step, trip, why, type Action, type State } from "../src/playgrounds/web-platform-dom-events/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
/** Press Ship as the browser would. */
const press = (s: State, id: number) => {
  const row = s.rows.find((r) => r.id === id)!;
  return step(s, { type: "clicked", id, ...outcome(s, row), path: ["button", "cell", "row", "table"] });
};

test("events: down the whole path, then up until something stops it", () => {
  assert.deepEqual(trip(null).down, ["page", "table", "row", "cell", "button"]);
  assert.deepEqual(trip(null).up, ["button", "cell", "row", "table", "page"]);
  assert.deepEqual(trip("button").up, ["button"]);
});

test("events: with a listener on each button, a new row does nothing", () => {
  let s = press(init(), 4181);
  assert.equal(s.rows.find((r) => r.id === 4181)!.shipped, true);
  s = press(run(s, { type: "add" }), 4183);
  assert.equal(s.last!.shipped, false);
  assert.equal(s.late.each, false);
  assert.equal(s.seen, 2, "the event travelled all the same");
  assert.match(why(s.last!), /was not in the page/);
});

test("events: one listener on the table serves the new row", () => {
  const s = press(run(init(), { type: "add" }, { type: "mode", mode: "one" }), 4183);
  assert.equal(s.late.one, true);
  assert.equal(s.rows[0].shipped, true);
});

test("events: stopPropagation hides the click from table and page", () => {
  let s = press(run(init(), { type: "mode", mode: "one" }, { type: "stop" }), 4180);
  assert.deepEqual([s.last!.shipped, s.last!.seen, s.seen, s.clicks], [false, false, 0, 1]);
  s = press(run(s, { type: "mode", mode: "each" }), 4180);
  assert.deepEqual([s.last!.shipped, s.seen], [true, 0], "the button works, and the page misses it");
});

test("events: at most six rows, and reset starts over", () => {
  const s = run(init(), { type: "add" }, { type: "add" }, { type: "add" }, { type: "add" });
  assert.equal(s.rows.length, 6);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
