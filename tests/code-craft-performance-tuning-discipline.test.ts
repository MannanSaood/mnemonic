import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGES, START, TARGET, init, lines, min, partTime, step, summary, total, verdict, type State } from "../src/playgrounds/code-craft-performance-tuning-discipline/model.ts";

const one = (s: State, ids: string[], keep: "keep" | "revert") => step(step(ids.reduce((x, id) => step(x, { type: "toggle", id }), s), { type: "measure" }), { type: keep });

test("the report starts at 45 minutes and the parts add up", () => {
  assert.equal(START, 45);
  assert.equal(partTime("names", []) / START, 0.6);
});
test("scenario 1: the clever rounding saves 1.2 minutes, the single query 25.6", () => {
  assert.equal(min(START - total(["bits"])), "1.2 min");
  assert.equal(min(START - total(["batch"])), "25.6 min");
  assert.ok(total(["cache"]) > START);
});
test("scenario 2: query and map meet the target with 9 lines, and no single change does", () => {
  const s = one(one(init(), ["batch"], "keep"), ["map"], "keep");
  assert.ok(total(s.kept) <= TARGET && lines(s.kept) === 9);
  assert.equal(min(total(s.kept)), "8.3 min");
  assert.match(summary(s), /After 2 runs.*8\.3 min.*2 changes and 9 more lines.*stop here/);
  for (const c of CHANGES) assert.ok(total([c.id]) > TARGET);
  assert.match(summary(one(init(), ["batch"], "keep")), /largest part is now "search the fee contract" with 11\.5 min/);
});
test("scenario 3: a good change hides a bad one in the same run", () => {
  const s = one(init(), ["map", "cache"], "keep");
  assert.match(verdict(s.runs[0]), /^7\.0 min less for 2 changes together/);
  assert.ok(total(["map"]) < total(["map", "cache"]));
  assert.deepEqual(one(init(), ["cache"], "revert").kept, []);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
