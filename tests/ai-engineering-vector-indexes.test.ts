import { test } from "node:test";
import assert from "node:assert/strict";
import { K, N, TENANT, ask, build, exact, init, measure, step } from "../src/playgrounds/ai-engineering-vector-indexes/model.ts";

const ix = build();

test("vector index: more candidates find more and cost more", () => {
  const t = measure(ix, false);
  assert.ok(t[0].recall > 0.7 && t[0].recall < 0.85, String(t[0].recall));
  assert.ok(t.at(-1)!.recall > 0.97);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].checks > t[i - 1].checks && t[i].recall >= t[i - 1].recall);
  assert.ok(t[0].checks < N / 15);
});

test("vector index: a filter applied afterwards leaves a short list", () => {
  const t = measure(ix, true);
  assert.ok(t[0].recall < 0.15 && t.at(-1)!.recall > 0.8);
  const a = ask(ix, { x: 0.45, y: 0.5 }, 10, true);
  assert.ok(a.got.length < 5 && a.got.every((i) => ix.points[i].tenant === TENANT));
});

test("vector index: exact search and the missed list agree", () => {
  const q = { x: 0.3, y: 0.6 }, a = ask(ix, q, 20, false);
  assert.deepEqual(a.truth, exact(ix, q, K));
  assert.equal(a.got.filter((i) => a.truth.includes(i)).length + a.missed.length, K);
});

test("vector index: layers get smaller towards the top", () => {
  for (let l = 1; l < ix.layers.length; l++) assert.ok(ix.layers[l].size < ix.layers[l - 1].size / 2);
});

test("vector index: a question stays on the map", () => {
  const s = step(init(), { type: "ask", q: { x: 1.4, y: -2 } });
  assert.deepEqual(s.q, { x: 1, y: 0 });
});
