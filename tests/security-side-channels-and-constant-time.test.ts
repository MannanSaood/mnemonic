import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL, EACH, LEN, SYMBOLS, best, goals, init, looked, step,
  type Action, type State,
} from "../src/playgrounds/security-side-channels-and-constant-time/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.done[s.done.length - 1];
const measure: Action = { type: "measure" }, finish: Action = { type: "finish" };
const random: Action = { type: "delay", value: "random" };
const constant: Action = { type: "compare", value: "constant" };
const repeat = (value: number): Action => ({ type: "repeat", value });

test("side channel: one bar stands out, by the time for one more character", () => {
  const bars = run(init(), measure).bars!;
  const ns = bars.map((b) => b.ns).sort((a, b) => a - b);
  assert.equal(ns[15] - ns[14], EACH);
  assert.equal(ns[14], ns[0]);
});

test("side channel: picking the slowest finds the token in 96 guesses (the predict answer)", () => {
  let s = init();
  for (let i = 0; i < LEN; i++) { s = step(s, measure); s = step(s, { type: "pick", symbol: best(s.bars!)! }); }
  assert.deepEqual([last(s).yes, last(s).requests], [true, 96]);
  assert.equal(LEN * SYMBOLS.length, 96);
  assert.equal(ALL, 16_777_216);
  assert.equal(goals(s).found, true);
  assert.deepEqual(run(init(), finish).done, s.done);
});

test("side channel: after a wrong pick every bar is the same", () => {
  let s = run(init(), measure);
  const wrong = SYMBOLS.split("").find((c) => c !== best(s.bars!))!;
  s = run(s, { type: "pick", symbol: wrong }, measure);
  assert.equal(best(s.bars!), null);
  s = run(s, { type: "back" }, finish);
  assert.equal(last(s).yes, true);
});

test("side channel: a random delay hides it from one request, and not from a thousand", () => {
  assert.equal(last(run(init(), random, finish)).yes, false);
  // Not luck: from the state left by each attempt, a thousand requests find it again.
  let s = run(init(), random, repeat(1000));
  for (let i = 0; i < 20; i++) s = step(s, finish);
  assert.equal(s.done.filter((d) => d.yes).length, 20);
  assert.equal(last(s).requests, 96_000);
  let once = run(init(), random);
  for (let i = 0; i < 50; i++) once = step(once, finish);
  assert.equal(once.done.filter((d) => d.yes).length, 0);
});

test("side channel: the same work every time gives equal bars, however often you ask", () => {
  let s = run(init(), constant, repeat(1000), measure);
  assert.equal(best(s.bars!), null);
  s = run(s, finish);
  assert.equal(last(s).yes, false);
  s = run(s, random);
  for (let i = 0; i < 20; i++) s = step(s, finish);
  assert.equal(s.done.some((d) => d.yes), false);
  assert.equal(goals(s).constant, true);
  assert.equal(looked("ffffff", "constant"), LEN);
});

test("side channel: changing the server starts a new attempt, finished ones stay, reset resets", () => {
  let s = run(init(), finish, measure);
  assert.equal(s.bars, null); // all six are picked, so there is nothing left to measure
  s = run(s, random);
  assert.deepEqual([s.picked, s.requests, s.done.length], ["", 0, 1]);
  assert.deepEqual(step(s, { type: "pick", symbol: "0" }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
