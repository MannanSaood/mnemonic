import { test } from "node:test";
import assert from "node:assert/strict";
import { LAST, MUGS, NORTH, PRODUCTS, SOUTH, baskets, init, nearest, step, world } from "../src/playgrounds/machine-learning-learned-embeddings/model.ts";

const next = (promo: boolean, i: number) => nearest(world(600, promo).kept[LAST], i);

test("embeddings: the two toners never share an order and end up side by side", () => {
  assert.ok(baskets(600, false).every((b) => !(b.includes(NORTH) && b.includes(SOUTH))));
  const n = next(false, NORTH)[0];
  assert.equal(n.i, SOUTH);
  assert.ok(n.like > 0.95);
});
test("embeddings: products of one habit are nearest to each other", () => {
  for (const group of [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]])
    for (const i of group) assert.ok(next(false, i).slice(0, 3).every((n) => group.includes(n.i)), PRODUCTS[i]);
});
test("embeddings: a promotion moves the mugs to the toner", () => {
  assert.equal(PRODUCTS[next(false, MUGS)[0].i], "filters");
  assert.equal(PRODUCTS[next(true, MUGS)[0].i], "envelopes");
  assert.ok(next(true, MUGS).find((n) => n.i === 0)!.like < 0.4);
});
test("embeddings: a few orders give a poorer map", () => {
  assert.equal(PRODUCTS[nearest(world(15, false).kept[LAST], NORTH)[1].i], "monitor");
});
test("embeddings: the prediction opens at the end of the training", () => {
  const s = step(init(), { type: "stop", value: LAST });
  assert.equal(s.revealed, true);
  assert.equal(step(s, { type: "promo" }).pick, MUGS);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
