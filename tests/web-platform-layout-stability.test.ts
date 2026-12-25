import { test } from "node:test";
import assert from "node:assert/strict";
import { LATE, init, load, none, shift, step, type Action, type State } from "../src/playgrounds/web-platform-layout-stability/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const all4: Action[] = LATE.map(() => ({ type: "next" }));

test("layout-stability: share of the window times distance", () => {
  // a box of half the window moves by a quarter: 0.75 * 0.25
  assert.equal(shift([{ id: "a", y: 0, h: 320 }], [{ id: "a", y: 160, h: 320 }]), 0.1875);
  assert.equal(shift([{ id: "a", y: 0, h: 0 }], [{ id: "a", y: 0, h: 320 }]), 0, "a new thing alone is no shift");
});

test("layout-stability: the photo does the most harm, and the numbers in the lesson", () => {
  const l = load(none);
  assert.equal(l.score.toFixed(2), "0.48");
  assert.equal(l.wrong, 30);
  assert.equal([...l.moves].sort((a, b) => b.score - a.score)[0].late, "photo");
  assert.equal(l.moves[1].px, 200);
});

test("layout-stability: three fixes reach the limit, four reach zero", () => {
  const three = load({ ...none, photo: true, ad: true, banner: true });
  assert.equal(three.score.toFixed(2), "0.03");
  assert.equal(three.wrong, 0);
  assert.equal(load({ font: true, photo: true, ad: true, banner: true }).score, 0);
});

test("layout-stability: a run is kept when the page is complete", () => {
  let s = run(init(), ...all4);
  assert.equal(s.runs.length, 1);
  s = run(s, { type: "hold", late: "photo" });
  assert.equal(s.here, 0);
  s = run(s, ...all4);
  assert.equal(s.runs.length, 2);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
