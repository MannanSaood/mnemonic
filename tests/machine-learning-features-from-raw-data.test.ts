import { test } from "node:test";
import assert from "node:assert/strict";
import { CITIES, START, TEST, encode, evaluate, fit, init, step } from "../src/playgrounds/machine-learning-features-from-raw-data/model.ts";

test("features: numbering the cities hardly helps, a column each does", () => {
  const none = evaluate({ ...START, city: "none" }).miss, number = evaluate(START).miss, columns = evaluate({ ...START, city: "columns" }).miss;
  assert.equal(Math.round(number), 226);
  assert.ok(none - number < 5);
  assert.ok(number - columns > 80);
});
test("features: all three repairs together bring 226 down to 58", () => {
  assert.equal(Math.round(evaluate({ size: "average", city: "columns", month: "columns" }).miss), 58);
});
test("features: with numbered cities whole cities are wrong by over 200 euros, with columns none by 80", () => {
  assert.ok(Math.max(...evaluate(START).cities.map(Math.abs)) > 200);
  assert.ok(evaluate({ ...START, size: "average", city: "columns" }).cities.every((v) => Math.abs(v) < 80));
});
test("features: a row has one city column set, and an unknown size is marked", () => {
  const f = TEST.find((x) => x.size === null)!, row = encode(f, { size: "average", city: "columns", month: "none" });
  assert.equal(row.filter((c) => CITIES.some((x) => x.name === c.name)).reduce((s, c) => s + c.value, 0), 1);
  assert.equal(row.find((c) => c.name === "size unknown")!.value, 1);
  assert.equal(encode(f, START).find((c) => c.name === "size")!.value, 0);
});
test("features: the fit finds a line it was given", () => {
  const w = fit([[1, 1], [1, 2], [1, 3]], [5, 7, 9]);
  assert.ok(Math.abs(w[0] - 3) < 0.01 && Math.abs(w[1] - 2) < 0.01);
});
test("features: versions are remembered once", () => {
  let s = step(init(), { type: "city", value: "columns" });
  s = step(s, { type: "city", value: "number" });
  assert.equal(s.tried.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
