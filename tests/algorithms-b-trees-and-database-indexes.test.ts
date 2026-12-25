import { test } from "node:test";
import assert from "node:assert/strict";
import { BEST, ROWS, SIZES, WAYS, init, parts, price, step, summary, target, type State } from "../src/playgrounds/algorithms-b-trees-and-database-indexes/model.ts";

function find(s: State): State {
  while (!s.found) { const t = target(s), p = parts(s).find((x) => t >= x.from && t < x.to)!; s = step(s, { type: "part", from: p.from }); }
  return s;
}
test("scenario 1: wider nodes need fewer reads for every target", () => {
  let s = init();
  for (const ways of WAYS) for (let k = 0; k < 4; k++) s = find(step(s, { type: "ways", ways }));
  assert.ok(s.tried[2]! >= 9 && s.tried[2]! <= 10);
  assert.deepEqual([s.tried[4], s.tried[10], s.tried[32]], [5, 3, 2]);
});
test("a wrong part costs nothing and moves nowhere", () => {
  const s = step(init(), { type: "part", from: 0 });
  assert.ok(s.wrong && s.size === 1000 && s.reads === 1);
});
test("scenario 2: a billion keys take 30, 4, 3 and 2 reads, and the time has a lowest point", () => {
  assert.deepEqual(SIZES.map((n) => price(n).reads), [30, 8, 4, 3, 3, 2, 2]);
  assert.equal(BEST, 16384);
  for (const n of SIZES) { const p = price(n); assert.ok(p.fanout ** p.reads >= ROWS && p.fanout ** (p.reads - 1) < ROWS); }
  const t = SIZES.map((n) => price(n).us), i = SIZES.indexOf(BEST);
  assert.ok(t.every((x, k) => k === 0 || (k <= i ? x < t[k - 1] : x > t[k - 1])));
});
test("the summary follows the reader", () => {
  let s = find(init());
  assert.match(summary(s), /10 reads at 2 ways.*Try a wider/);
  s = step(s, { type: "node", node: 1048576 });
  assert.match(summary(s), /too wide/);
  s = step(s, { type: "node", node: 16384 });
  assert.match(summary(s), /3 reads away, 0\.32 ms.*30 reads and 3\.00 ms/);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
