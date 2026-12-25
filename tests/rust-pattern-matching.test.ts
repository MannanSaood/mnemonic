import { test } from "node:test";
import assert from "node:assert/strict";
import { check, deliver, init, step, type Action, type State } from "../src/playgrounds/rust-pattern-matching/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());
const variant: Action = { type: "variant" };

test("matching: a catch-all takes the new variant in silence, and the webhook is dropped", () => {
  const s = play(variant, { type: "deliver" });
  const v = check(s.arms, s.cond, true);
  assert.equal(v.compiles, true);
  assert.deepEqual(v.unreachable, []);
  assert.equal(s.sawSilence, true);
  assert.deepEqual(s.swallowed!.tries.map((t) => t.at), [0, 2, 6, 14, 30]);
  assert.equal(s.swallowed!.delivered, false);
});

test("matching: named arms leave a gap that the compiler reports", () => {
  const s = play({ type: "remove", i: 3 }, { type: "add", id: "retry" });
  assert.equal(check(s.arms, s.cond, false).compiles, true);
  const t = step(s, variant);
  assert.deepEqual(check(t.arms, t.cond, true).missing, ["(RateLimited, 0..=4)"]);
  assert.equal(t.sawError, true);
  assert.equal(step(t, { type: "deliver" }).run, null);
  const u = step(step(t, { type: "add", id: "limited" }), { type: "deliver" });
  assert.deepEqual(u.handled!.tries.map((x) => x.at), [0, 60]);
  assert.equal(u.handled!.delivered, true);
});

test("matching: an arm after the catch-all is unreachable until it moves up", () => {
  const s = play(variant, { type: "add", id: "limited" });
  assert.deepEqual(check(s.arms, s.cond, true).unreachable, [4]);
  const t = step(s, { type: "up", i: 4 });
  assert.deepEqual(check(t.arms, t.cond, true).unreachable, []);
  assert.equal(step(t, { type: "deliver" }).handled!.delivered, true);
});

test("matching: a guard does not count, a range does", () => {
  const base = play({ type: "remove", i: 3 }, { type: "add", id: "retry" });
  assert.equal(check(base.arms, "range", false).compiles, true);
  const v = check(base.arms, "guard", false);
  assert.deepEqual(v.missing, ["(Refused, other, 0..=4)", "(TimedOut, 0..=4)", "(Unreachable, 0..=4)"]);
  // at run time the guarded arm would have taken those cells
  assert.equal(v.cells.filter((c) => !c.covered).every((c) => base.arms[c.arm] === "retry"), true);
});

test("matching: before the variant a 429 is a refusal", () => {
  assert.deepEqual(deliver(init().arms, "any", false)!.tries.map((t) => t.does), ["giveUp"]);
});

test("matching: retry before the limit on tries retries for ever, and the arm below is partly dead", () => {
  const s = play({ type: "remove", i: 3 }, { type: "add", id: "retry" }, { type: "up", i: 3 }, { type: "up", i: 2 });
  assert.deepEqual(s.arms, ["done", "retry", "late", "client"]);
  assert.deepEqual(check(s.arms, "any", false).unreachable, [2, 3]);
});

test("matching: reset and guess", () => {
  assert.deepEqual(step(play(variant), { type: "reset" }), init());
  assert.equal(play({ type: "guess", guess: "error" }, variant, { type: "guess", guess: "nothing" }).guess, "error");
});
