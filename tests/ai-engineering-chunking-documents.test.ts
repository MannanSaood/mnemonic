import { test } from "node:test";
import assert from "node:assert/strict";
import { FLAT, QUESTIONS, SIZES, chunks, init, judge, rank, step, type Setup } from "../src/playgrounds/ai-engineering-chunking-documents/model.ts";

const good = (s: Setup) => QUESTIONS.filter((q) => judge(s, q).ok).length;

test("chunking: a cut every 200 characters answers the electronics question with the clothing rule", () => {
  const v = judge({ cut: "size", size: 200, path: false }, QUESTIONS[0]);
  assert.equal(v.fact, false);
  assert.ok(v.top.text.includes("60 days") && v.top.text.endsWith("Electronics"));
});

test("chunking: clean cuts without a heading answer nothing, with a heading everything", () => {
  for (const size of SIZES) {
    assert.equal(good({ cut: "heading", size, path: false }), 0);
    assert.equal(good({ cut: "heading", size, path: true }), 3);
  }
});

test("chunking: fixed cuts lose no character", () => {
  for (const size of SIZES) {
    const cs = chunks({ cut: "size", size, path: false });
    assert.equal(cs.map((c) => FLAT.slice(c.from, c.to)).join(""), FLAT);
  }
});

test("chunking: passages cut at sentences end with a full stop and respect the limit", () => {
  for (const c of chunks({ cut: "heading", size: 120, path: false })) assert.ok(c.text.endsWith(".") && c.text.length <= 121, c.text);
});

test("chunking: words that no passage has score zero, and the prediction locks", () => {
  assert.ok(rank(chunks(init()), "zebra").every((r) => r.score === 0));
  assert.equal(step(step(init(), { type: "ask" }), { type: "predict", value: "elec" }).prediction, null);
});
