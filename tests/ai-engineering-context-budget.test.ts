import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELS, PLACES, cost, init, rate, step, type Docs, type ModelId } from "../src/playgrounds/ai-engineering-context-budget/model.ts";

test("context budget: 20 documents with the right one in the middle are worse than none", () => {
  assert.ok(rate("a", "20", 10) < MODELS.a.none);
  assert.ok(rate("a", "20", 1) > rate("a", "20", 20) && rate("a", "20", 20) > rate("a", "20", 10));
});

test("context budget: the right document alone is best for every model", () => {
  for (const m of Object.keys(MODELS) as ModelId[]) for (const d of ["10", "20", "30"] as Docs[]) {
    assert.equal(MODELS[m].rates[d as "10"].length, PLACES[d].length);
    for (const p of PLACES[d]) assert.ok(rate(m, d, p) < MODELS[m].only);
  }
});

test("context budget: the effect of place differs between models", () => {
  const drop = (m: ModelId) => rate(m, "20", 1) - Math.min(...MODELS[m].rates["20"]);
  assert.ok(drop("a") > 20 && drop("c") < 5);
});

test("context budget: cost follows the tokens", () => {
  assert.ok(cost("a", "20", 10000, 1) / cost("a", "1", 10000, 1) > 18);
  assert.equal(Math.round(cost("a", "20", 10000, 1)), 884);
});

test("context budget: steps keep a measured place", () => {
  let s = step(init(), { type: "ask" });
  s = step(s, { type: "docs", docs: "30" });
  assert.equal(s.place, 10);
  s = step(s, { type: "place", place: 7 });
  assert.equal(s.place, 10);
  s = step(step(s, { type: "place", place: 30 }), { type: "docs", docs: "10" });
  assert.equal(s.place, 5);
  assert.equal(rate("a", "0", step(s, { type: "docs", docs: "0" }).place), 56);
});
