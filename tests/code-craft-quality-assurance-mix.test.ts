import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, BEST, CHECKS, KINDS, START, TOTAL, escaped, finds, gain, init, run, step, summary, type Check } from "../src/playgrounds/code-craft-quality-assurance-mix/model.ts";

test("100 bugs, and each check finds exactly its share of each kind", () => {
  assert.equal(TOTAL, 100);
  for (const c of ALL) KINDS.forEach((k, i) => assert.equal(new Set(finds(c, i)).size, Math.round(CHECKS[c].rate[k.id] * k.n)));
});
test("a further check never lets more through, and the order does not matter", () => {
  for (let m = 0; m < 2 ** ALL.length; m++) {
    const set = ALL.filter((_, i) => (m >> i) & 1);
    for (const c of ALL) assert.ok(gain(set, c) >= 0);
    assert.equal(escaped([...set].reverse()), run(set).flat().filter((x) => x === null).length);
  }
});
test("scenario 1: more of the same removes 10, other kinds of checks remove 36", () => {
  assert.deepEqual([escaped(START), escaped(["review", "review2", "unit", "unit2"]), escaped(BEST)], [52, 42, 16]);
  assert.deepEqual(BEST, ["review", "unit", "types", "canary"]);
  assert.deepEqual((["review2", "unit2", "types", "random", "canary"] as Check[]).map((c) => gain(START, c)), [7, 3, 14, 10, 25]);
});
test("scenario 2: at most four checks, and the summary follows", () => {
  let s = init();
  for (const check of ["review2", "unit2", "types"] as Check[]) s = step(s, { type: "toggle", check });
  assert.equal(s.on.length, 4);
  assert.match(summary(s), /4 checks let 42 of 100.*Twice as many unit tests" finds only/);
  for (const check of ["review2", "unit2", "types", "canary"] as Check[]) s = step(s, { type: "toggle", check });
  assert.match(summary(s), /4 checks let 16 of 100.*No other 4 do better/);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
