import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GUESSES, HUNCH_MINUTES, ROWS, alive, bankTotal, forecast, importTotal, init, keyOf, keyVisible, listed, rowsOf, seconds, step,
  type Action, type Run, type State,
} from "../src/playgrounds/code-craft-debugging-scientifically/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const pick = (preset: "all" | "smallest" | "first" | "second"): Action => ({ type: "pick", preset });
const run: Action = { type: "run" };
const lastRun = (s: State) => s.log[s.log.length - 1] as Run;

test("debugging: the full file is 2.50 short, and a separator in the key fixes it", () => {
  assert.equal(bankTotal(ROWS) - importTotal(ROWS), 250);
  assert.equal(importTotal(ROWS, "|"), bankTotal(ROWS));
  assert.equal(keyOf(ROWS[6], ""), keyOf(ROWS[9], ""));
});

test("debugging: several rows are worth 2.50, so the amount alone does not name the lost row", () => {
  assert.equal(ROWS.filter((r) => r.amount === "2.50").length, 3);
});

test("debugging: running the whole file again teaches nothing", () => {
  const s = go(init(), run);
  assert.deepEqual(lastRun(s).ruledOut, []);
  assert.equal(lastRun(s).shrunk, false);
  assert.deepEqual(forecast(init()), { fail: 4, pass: 0 });
});

test("debugging: the first half passes and rules out three guesses at once", () => {
  const s = go(init(), pick("first"), run);
  assert.equal(lastRun(s).failed, false);
  assert.deepEqual(lastRun(s).ruledOut, ["comma", "accent", "negative"]);
});

test("debugging: the second half fails, shrinks the input and rules out size and accents", () => {
  const s = go(init(), pick("second"), run);
  assert.equal(lastRun(s).failed, true);
  assert.deepEqual(lastRun(s).ruledOut, ["accent", "size"]);
  assert.deepEqual(s.smallest, [6, 7, 8, 9, 10, 11]);
});

test("debugging: both halves of the six rows pass alone, so the failure needs two rows", () => {
  const s = go(init(), pick("second"), run, pick("first"), run, pick("second"), run);
  const [, a, b] = s.log as Run[];
  assert.deepEqual([a.failed, b.failed], [false, false]);
  assert.equal(s.smallest.length, 6);
});

test("debugging: shrinking to two rows reveals the fifth guess, and its fix works", () => {
  let s = go(init(), pick("first"), run, pick("second"), run);
  assert.deepEqual(alive(s), [], "the team's guesses are all gone");
  assert.equal(listed(s).length, 4);
  for (const row of [7, 8, 10, 11]) s = go(s, pick("smallest"), { type: "toggle", row }, run);
  assert.deepEqual(rowsOf(s.smallest).map((r) => r.ref), ["INV-48", "INV-481"]);
  assert.ok(keyVisible(s));
  assert.deepEqual(alive(s).map((g) => g.id), ["key"]);
  s = go(s, { type: "fix", guess: "key" });
  assert.equal(s.fixed, true);
  assert.ok(seconds(s) < HUNCH_MINUTES * 60 / 2, "quicker than half of patching by hunch");
  assert.equal(step(s, run), s, "nothing runs after the fix");
});

test("debugging: no row of the last two can be removed", () => {
  for (const i of [6, 9]) assert.equal(importTotal([ROWS[i]]), bankTotal([ROWS[i]]));
});

test("debugging: fixing every starting guess leaves the bug and costs an hour", () => {
  const s = go(init(), ...GUESSES.slice(0, 4).map((g): Action => ({ type: "fix", guess: g.id })));
  assert.equal(s.fixed, false);
  assert.equal(seconds(s), HUNCH_MINUTES * 60);
  assert.equal(HUNCH_MINUTES, 60);
  assert.equal(step(s, { type: "fix", guess: "key" }), s, "the real cause is not on the list yet");
});

test("debugging: an empty pick cannot run, and reset starts over", () => {
  let s = init();
  for (let row = 0; row < ROWS.length; row++) s = step(s, { type: "toggle", row });
  assert.equal(step(s, run), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
