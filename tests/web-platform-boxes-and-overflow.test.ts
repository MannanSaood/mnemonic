import { test } from "node:test";
import assert from "node:assert/strict";
import { FIXED, init, itemWidth, judge, outer, step, type Action, type Measure, type State } from "../src/playgrounds/web-platform-boxes-and-overflow/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
/** Lay the card out as a browser would, for a text with the given widths. */
function measure(s: State, frame = 290, longest = 250, full = 290): Measure {
  const card = outer(s, frame), item = itemWidth(s, frame, longest, full);
  const itemRight = 17 + 48 + item, buttonRight = itemRight + 80;
  const text = s.text === "break" ? Math.min(item, longest) : s.text === "dots" ? item : longest;
  return { frame, card, item, scroll: Math.max(frame, card, buttonRight, 65 + text), textRight: 65 + text, itemRight, buttonRight, cut: s.text === "dots" && full > item + 1 };
}
const verdict = (s: State) => judge(s, measure(s));

test("boxes: padding and border are added by default", () => {
  assert.equal(outer(init(), 290), 324);
  assert.equal(outer({ borderBox: true }, 290), 290);
  assert.equal(FIXED, 128);
});

test("boxes: border-box alone leaves the email too wide", () => {
  const s = run(init(), { type: "borderBox", on: true });
  assert.equal(measure(s).card, 290);
  const v = verdict(s);
  assert.ok(v.sideways > 0);
  assert.match(v.why, /longest piece/);
});

test("boxes: hiding the overflow makes the button unreachable", () => {
  const v = verdict(run(init(), { type: "hide" }));
  assert.equal(v.sideways, 0);
  assert.equal(v.button, false);
  assert.equal(v.ok, false);
});

test("boxes: break-word needs min-width 0", () => {
  const only = run(init(), { type: "borderBox", on: true }, { type: "text", text: "break" });
  assert.equal(verdict(only).ok, false);
  assert.equal(verdict(run(only, { type: "minZero", on: true })).ok, true);
});

test("boxes: min-width 0 alone runs over the button, dots cut the address", () => {
  const s = run(init(), { type: "borderBox", on: true }, { type: "minZero", on: true });
  assert.match(verdict(s).why, /runs over the button/);
  const dots = verdict(run(s, { type: "text", text: "dots" }));
  assert.equal(dots.sideways, 0);
  assert.equal(dots.readable, false);
});

test("boxes: the first fit is remembered with the reader's text", () => {
  let s = run(init(), { type: "email", email: "a".repeat(50) }, { type: "borderBox", on: true }, { type: "minZero", on: true }, { type: "text", text: "break" });
  s = step(s, { type: "seen", ok: true, frame: 290 });
  assert.deepEqual(s.solved, { frame: 290, letters: 50, changes: 3 });
  assert.equal(step(init(), { type: "seen", ok: true, frame: 290 }).solved, null, "nothing counts before measuring");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
