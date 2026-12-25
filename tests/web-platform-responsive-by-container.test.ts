import { test } from "node:test";
import assert from "node:assert/strict";
import { card, css, init, place, step, type Action, type State } from "../src/playgrounds/web-platform-responsive-by-container/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("container: the media query squeezes the card in the sidebar", () => {
  const c = card(init(), "sidebar");
  assert.deepEqual([c.columns, c.text, c.ok], [2, 127, false]);
  assert.equal(card(init(), "main").ok, true);
});

test("container: the container query gives the two places different layouts", () => {
  const s = run(init(), { type: "way", way: "container" });
  assert.equal(card(s, "sidebar").columns, 1);
  assert.equal(card(s, "sidebar").ok, true);
  assert.equal(card(s, "main").columns, 2);
  assert.deepEqual(s.seen, { media: 7.9, container: 16.6 });
});

test("container: dragging the edge changes the layout without the window", () => {
  const s = run(init(), { type: "way", way: "container" }, { type: "side", side: 400 });
  assert.equal(card(s, "sidebar").columns, 2);
  assert.equal(s.win, 1000);
});

test("container: em units follow the text size, px do not", () => {
  const s = run(init(), { type: "way", way: "container" }, { type: "side", side: 400 }, { type: "scale", scale: 2 });
  assert.equal(card(s, "sidebar").columns, 1);
  assert.equal(card(s, "sidebar", "media").columns, 2);
  assert.ok(card(run(s, { type: "side", side: 290 }), "sidebar").ok, "still readable at 200%");
});

test("container: a narrow window puts the sidebar below, and the stylesheet follows", () => {
  const s = run(init(), { type: "win", win: 500 }, { type: "fixed" });
  assert.equal(place(s, "sidebar"), 500);
  assert.match(css(s, ""), /@media \(width >= 600px\)/);
  assert.match(css(s, ""), /height: 190px/);
  assert.match(css(run(s, { type: "way", way: "container" }), ""), /@container \(width >= 24em\)/);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
