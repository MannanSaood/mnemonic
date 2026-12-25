import { test } from "node:test";
import assert from "node:assert/strict";
import { board, fates, init, lostMinutes, mergedOn, repairHours, step, stopped, type Action, type State } from "../src/playgrounds/delivery-and-cloud-integrating-daily/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());

test("work reaches the main line at the end of the merge day", () => {
  assert.deepEqual([0, 4, 5].map((d) => mergedOn(d, 5)), [4, 4, 9]);
  assert.equal(mergedOn(3, 1), 3);
});

test("nine days of green builds show no clash on long branches", () => {
  let s = init();
  for (let i = 0; i < 9; i++) s = step(s, { type: "day" });
  const b = board(s);
  assert.equal(b.builds, 54);
  assert.equal(b.found.length, 0);
  assert.equal(b.hidden.length, 5);
  assert.equal(board(step(s, { type: "day" })).found.length, 5);
});

test("the same clashes cost less the sooner they meet", () => {
  assert.deepEqual([1, 2, 5, 10].map(repairHours), [5, 11, 25, 55]);
  assert.ok(fates(1).every((f) => f.hidden === 0));
});

test("runs are remembered, and a new rhythm starts at day 0", () => {
  const s = play({ type: "all" }, { type: "every", value: 1 }, { type: "all" });
  assert.deepEqual(s.runs, { 1: 5, 10: 55 });
  assert.equal(step(s, { type: "every", value: 2 }).day, 0);
});

test("a revert costs others minutes, waiting costs them the day", () => {
  assert.equal(lostMinutes("revert"), 5);
  assert.equal(stopped("revert"), 1);
  assert.equal(lostMinutes("fix"), 85 + 50 + 15);
  assert.equal(stopped("wait"), 5);
  assert.equal(lostMinutes("wait"), 235 + 200 + 165 + 110 + 40);
});
