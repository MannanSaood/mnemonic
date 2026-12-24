import { test } from "node:test";
import assert from "node:assert/strict";
import {
  START, bitsLeft, fits, goals, guess, init, mine, nextState, prevState, seedOf, seedTime, shrink, step, stream, theirs,
  type Action, type State,
} from "../src/playgrounds/security-randomness-and-entropy/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const read: Action = { type: "read" };
const send: Action = { type: "send" };
// Fixed bytes standing in for the operating system's generator.
const OS = "8f1d0c7be2a94461b35a9e07d8c2f61403be5d7a19c84e2fa6d0b37c5e81f2946c0ad93e7b1542f8c6e09d1b34a7f5820e6db8c391fa4d7205be83c61f9a70d4";

test("randomness: the formula runs backwards, so a state gives the past as well as the future", () => {
  for (const s of [0, 1, 0xdeadbeef, 0xffffffff]) assert.equal(prevState(nextState(s)), s);
});

test("randomness: the shortcut search finds exactly what trying every start time finds", () => {
  const s = run(init(), { type: "knows", value: "minute" }, read);
  const from = START - (START % 60_000);
  let slow = 0;
  for (let ms = from; ms < from + 60_000; ms++) if (stream(seedOf(ms), 4) === mine(s).slice(0, 4)) slow++;
  assert.equal(fits(s).count, slow);
});

test("randomness: knowing nothing, 8 of 32 characters give the next token (the predict answer)", () => {
  const s = run(init(), read, read);
  assert.deepEqual(shrink(s), [2 ** 32, 65536, 1]);
  const g = guess(s)!;
  assert.equal(mine(s).slice(0, 8) + g.rest, mine(s));
  assert.equal(g.next, theirs(s));
  assert.equal(bitsLeft(s), 0);
  const done = step(s, send);
  assert.equal(done.log[0].right, true);
  assert.equal(goals(done).blind, true);
});

test("randomness: knowing the day or the minute shrinks the space before a character is read", () => {
  const day = run(init(), { type: "knows", value: "day" });
  assert.equal(fits(day).count, 86_400_000);
  assert.ok(fits(step(day, read)).count < 3000);
  const minute = run(init(), { type: "knows", value: "minute" }, read);
  assert.equal(fits(minute).count, 1);
  assert.equal(seedTime(minute, guess(minute)!.seed), START);
  assert.equal(goals(step(minute, send)).minute, true);
});

test("randomness: a token twice as long is no harder", () => {
  const s = run(init(), { type: "len", value: 64 }, read, read);
  assert.equal(guess(s)!.next, theirs(s));
  assert.equal(goals(step(s, send)).long, true);
});

test("randomness: no seed explains the operating system's token, and the guess fails", () => {
  let s = run(init(), { type: "gen", value: "os", osHex: OS });
  assert.equal(bitsLeft(s), 128);
  s = run(s, read, read, read, read);
  assert.equal(fits(s).count, 0);
  assert.equal(guess(s), null);
  assert.equal(bitsLeft(s), 128);
  s = step(s, send);
  assert.deepEqual([s.log[0].right, goals(s).os], [false, true]);
});

test("randomness: sending with several seeds left is no guess, and settings start over", () => {
  let s = run(init(), read, send);
  assert.deepEqual([s.log[0].guessed, s.log[0].right], [false, false]);
  s = step(s, { type: "knows", value: "day" });
  assert.deepEqual([s.read, s.sent, s.log.length], [0, false, 1]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("randomness: a restart at any time is just another seed", () => {
  for (let i = 0; i < 20; i++) {
    let s = run(init(), { type: "restart", startMs: START + i * 7_654_321, osHex: OS }, read, read, read);
    assert.equal(guess(s)!.next, theirs(s));
  }
});
