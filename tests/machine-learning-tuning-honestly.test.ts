import { test } from "node:test";
import assert from "node:assert/strict";
import { init, now, play, step } from "../src/playgrounds/machine-learning-tuning-honestly/model.ts";

const best = (r: ReturnType<typeof play>) => r.scores[r.winner];
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const seeds = Array.from({ length: 20 }, (_, i) => i + 1);

test("tuning: the guided numbers", () => {
  let s = step(init(), { type: "tries", value: 100 });
  assert.equal(best(now(s)), 0.585);
  s = step(s, { type: "open" });
  assert.equal(s.revealed, true);
  assert.equal(now(s).sealed.toFixed(3), "0.491");
  assert.equal(best(play(100, 50, false, 2)), 0.68);
});
test("tuning: more tries raise the best score and not the sealed one", () => {
  const top = [1, 10, 100, 1000].map((t) => mean(seeds.map((x) => best(play(t as 1, 200, false, x)))));
  assert.ok(top[0] < top[1] && top[1] < top[2] && top[2] < top[3]);
  assert.ok(Math.abs(mean(seeds.map((x) => play(1000, 200, false, x).sealed)) - 0.5) < 0.01);
});
test("tuning: more customers per score leave less room for luck", () => {
  assert.ok(best(play(1000, 2000, false, 2)) < 0.545);
  assert.ok(best(play(1000, 50, false, 2)) > 0.7);
});
test("tuning: a really good setting is found with enough customers and lost with few", () => {
  const found = (c: 50 | 2000) => seeds.filter((x) => { const r = play(100, c, true, x); return r.winner === r.real; }).length;
  assert.equal(found(2000), 20);
  assert.ok(found(50) < 10);
});
test("tuning: the sealed set opens once for each round", () => {
  const s = step(step(init(), { type: "open" }), { type: "open" });
  assert.equal(s.looks, 1);
  assert.equal(step(s, { type: "again" }).opened, false);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
