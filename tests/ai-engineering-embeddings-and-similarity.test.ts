import { test } from "node:test";
import assert from "node:assert/strict";
import { ARTICLES, QUERIES, byMeaning, byWords, cosine, embed, init, step } from "../src/playgrounds/ai-engineering-embeddings-and-similarity/model.ts";

const [stop, code, not] = QUERIES;

test("embeddings: a paraphrase shares no word and is still nearest", () => {
  assert.ok(byWords(stop.text).every((h) => h.score === 0));
  assert.equal(byMeaning(stop.text)[0].id, stop.want);
});

test("embeddings: words find the exact code, meaning puts the wrong code first", () => {
  assert.deepEqual(byWords(code.text).filter((h) => h.score > 0), [{ id: 6, score: 1 }]);
  assert.equal(byMeaning(code.text)[0].id, 7);
});

test("embeddings: a negation keeps the same nearest article", () => {
  assert.equal(byMeaning(not.text)[0].id, 1);
  assert.equal(byWords(not.text)[0].id, 1);
});

test("embeddings: vectors have length one and unknown words have none", () => {
  for (const a of ARTICLES) assert.ok(Math.abs(cosine(embed(a.text), embed(a.text)) - 1) < 1e-9);
  assert.ok(embed("zebra").every((x) => x === 0));
});

test("embeddings: tried questions are counted and the prediction locks", () => {
  let s = step(step(init(), { type: "ask", text: stop.text }), { type: "ask", text: stop.text });
  s = step(s, { type: "predict", value: "right" });
  assert.deepEqual(s.asked, ["stop"]);
  assert.equal(s.prediction, null);
});
