import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLES, bill, count, guess, init, step, tokenize, type Action } from "../src/playgrounds/ai-engineering-tokens-and-cost/model.ts";

test("tokens: a common word is one token and a rare one is several", () => {
  assert.equal(count(" payment"), 1);
  assert.ok(count(" chargeback") > 1);
  assert.equal(tokenize("Please check the order.").map((t) => t.text).join(""), "Please check the order.");
});

test("tokens: the same ticket needs more tokens in German, JSON and above all Hindi", () => {
  const en = count(SAMPLES.en.text);
  assert.ok(en < SAMPLES.en.text.length / 3);
  assert.ok(count(SAMPLES.de.text) > 2 * en);
  assert.ok(count(SAMPLES.json.text) > 2 * en);
  assert.ok(count(SAMPLES.hi.text) >= 5 * en, `${count(SAMPLES.hi.text)} vs ${en}`);
});

test("tokens: output dominates the default bill and the character guess is far too low", () => {
  const s = [{ type: "show" }, { type: "sample", sample: "en" }].reduce((x, a) => step(x, a as Action), init());
  const b = bill(s, count(s.text));
  assert.ok(b.output > 2 * b.input);
  assert.ok(guess(s) < b.total / 10);
  assert.equal(bill({ ...s, answer: 0 }, 0).output, 0);
});

test("tokens: bad numbers become zero", () => {
  assert.equal(step(init(), { type: "set", name: "tickets", value: NaN }).tickets, 0);
});
