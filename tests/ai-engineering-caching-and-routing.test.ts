import { test } from "node:test";
import assert from "node:assert/strict";
import { START, TOTAL, bill, init, reusable, route, step, type BlockId } from "../src/playgrounds/ai-engineering-caching-and-routing/model.ts";

const GOOD: BlockId[] = ["rules", "handbook", "customer", "time", "question"];

test("caching: a changing first line leaves nothing to reuse", () => {
  assert.equal(TOTAL, 9130);
  assert.equal(reusable(START), 0);
  assert.equal(bill(START, 200).perCall, TOTAL);
});

test("caching: fixed blocks first can all be reused", () => {
  assert.equal(reusable(GOOD), 9000);
  assert.ok(bill(GOOD, 200).saved > 0.85);
  assert.equal(reusable(["rules", "time", "handbook", "customer", "question"]), 3000);
});

test("caching: rare calls save little or cost more", () => {
  assert.ok(bill(GOOD, 5).saved < 0.2);
  assert.ok(bill(GOOD, 1).saved < 0);
});

test("routing: cheap at first, then wrong answers rise", () => {
  assert.equal(route(0).wrong, 5);
  assert.equal(route(50).wrong, 5);
  assert.ok(route(50).price < 55);
  assert.ok(route(100).wrong > 25);
});

test("caching: moves stay inside the list", () => {
  assert.deepEqual(step(init(), { type: "move", id: "time", by: -1 }).order, START);
  assert.equal(step(init(), { type: "move", id: "time", by: 1 }).order[1], "time");
});
