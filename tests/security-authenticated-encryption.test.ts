import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AMOUNT_AT, altText, altered, combine, flipped, forgeTags, goals, init, message, mine, step, theirs, xor,
  type Action, type State,
} from "../src/playgrounds/security-authenticated-encryption/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.log[s.log.length - 1];
const bit = (b: number): Action => ({ type: "bit", bit: b });
const deliver: Action = { type: "deliver" };
const tag: Action = { type: "protect", value: "tag" };
const reuse: Action = { type: "reuse", value: true };

test("aead: one flipped ciphertext bit changes one character and nothing else (the predict answer)", () => {
  const s = run(init(), bit(3), deliver);
  assert.equal(flipped(s), 1);
  assert.equal(altText(s), "PAY 8000100 TO ACCT 4471");
  assert.deepEqual([last(s).accepted, last(s).paid], [true, 8_000_100]);
  assert.equal(goals(s).raise, true);
});

test("aead: every flip lands on the same bit of the text, at every position", () => {
  const before = altText(init());
  for (let i = 0; i < 24; i++) for (let b = 0; b < 8; b++) {
    const t = altText(run(init(), { type: "at", index: i }, bit(b)));
    for (let j = 0; j < 24; j++) assert.equal(t.charCodeAt(j) ^ before.charCodeAt(j), i === j ? 1 << b : 0);
  }
});

test("aead: with a tag, the same change is refused and nothing is decrypted", () => {
  const s = run(init(), tag, bit(3), deliver);
  assert.deepEqual([last(s).accepted, last(s).read, last(s).paid], [false, null, null]);
  assert.equal(goals(s).refused, true);
  assert.equal(last(run(init(), tag, deliver)).paid, 100);
});

test("aead: a repeated nonce gives away the other payout, with or without a tag", () => {
  const s = run(init(), tag, reuse, { type: "combine" });
  assert.equal(s.leaked, message(48200, "9038"));
  const fresh = run(init(), { type: "combine" });
  assert.equal(fresh.leaked, null);
  assert.notEqual(combine(fresh), message(48200, "9038"));
  // What leaks is the XOR of the two texts.
  assert.deepEqual(xor(mine(s).cipher, theirs(s).cipher), xor([...message(100, "4471")].map((c) => c.charCodeAt(0)), [...message(48200, "9038")].map((c) => c.charCodeAt(0))));
});

test("aead: a repeated nonce lets a changed message through, for every amount asked", () => {
  for (const amount of [0, 1, 100, 250, 4999, 7_654_321]) {
    const s = run(init(), tag, reuse, { type: "amount", value: amount }, bit(0), { type: "forge" }, deliver);
    assert.equal(last(s).accepted, true, String(amount));
    assert.ok(last(s).tries < 30);
    assert.equal(goals(s).forge, true);
  }
});

test("aead: with fresh nonces, tags worked out the same way are refused", () => {
  for (const amount of [1, 100, 250, 4999]) {
    const s = run(init(), tag, { type: "amount", value: amount }, bit(3), { type: "forge" }, deliver);
    assert.equal(last(s).accepted, false);
    assert.ok(forgeTags(s).length < 30);
  }
});

test("aead: any further change makes the worked-out tag useless", () => {
  let s = run(init(), tag, reuse, bit(3), { type: "forge" });
  assert.notEqual(s.forged, null);
  s = run(s, bit(0), deliver);
  assert.deepEqual([s.forged, last(s).accepted], [null, false]);
});

test("aead: amounts are clamped, changes clear, reset resets", () => {
  let s = run(init(), { type: "amount", value: 99_999_999 });
  assert.equal(s.amount, 9_999_999);
  s = run(s, { type: "amount", value: Number.NaN }, bit(1), { type: "clear" });
  assert.deepEqual([s.amount, flipped(s), s.at], [0, 0, AMOUNT_AT]);
  assert.deepEqual(altered(s), mine(s).cipher);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
