import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, average, init, multiply, pairs, risk, smallestHost, step, total, ways } from "../src/playgrounds/math-for-cs-generating-functions/model.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not near ${b}`);

test("generating functions: the product gives the same as going through all cases", () => {
  const list = KINDS.mixed, seen: number[] = [];
  (function go(left: number, size: number, p: number) {
    if (left === 0) { seen[size] = (seen[size] ?? 0) + p; return; }
    list.forEach((q, k) => { if (q) go(left - 1, size + k, p * q); });
  })(5, 0, 1);
  total("mixed", 5).forEach((p, k) => near(p, seen[k] ?? 0));
});

test("generating functions: the pairs add up to the place", () => {
  const one = KINDS.mixed, two = multiply(one, one);
  for (let k = 0; k < two.length; k++) near(pairs(one, one, k).reduce((s, p) => s + p.x * p.y, 0), two[k]);
});

test("generating functions: 24 containers need 68 GB for 1 in 1,000", () => {
  const list = total("mixed", 24);
  near(average(list), 40.8);
  near(risk(list, 64), 0.00257, 0.00001);
  assert.equal(smallestHost(list, 0.001), 68);
  assert.ok(risk(list, 68) <= 0.001 && risk(list, 67) > 0.001);
});

test("generating functions: ways to pay", () => {
  assert.equal(ways([1, 2, 5], 10), 10);
  assert.equal(ways([1, 2, 5, 10, 20, 50, 100, 200], 200), 73682);
});

test("generating functions: the answer opens after a host was chosen for 24", () => {
  const s = step(init(), { type: "containers", value: 24 });
  assert.equal(s.revealed, false);
  assert.equal(step(s, { type: "host", value: 70 }).revealed, true);
});
