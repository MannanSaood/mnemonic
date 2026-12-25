import { test } from "node:test";
import assert from "node:assert/strict";
import { NUMBERS as N, START, init, outcome, price, step, survived, type Setup } from "../src/playgrounds/delivery-and-cloud-regions-and-zones/model.ts";
const spread: Setup = { ...START, app2: "B", standby: "B", queue: "both" };

test("two copies in one zone survive a disk and not the zone", () => {
  assert.ok(survived(outcome(START, N, "disk")));
  assert.equal(outcome(START, N, "zone").down, 6);
});
test("moving only the app does not help", () => {
  const o = outcome({ ...START, app2: "B" }, N, "zone");
  assert.equal(o.down, 6); assert.match(o.why, /database and the queue/);
});
test("the spread setup survives the zone at the same price", () => {
  assert.ok(survived(outcome(spread, N, "zone")));
  assert.equal(price(spread, N), price(START, N));
});
test("the standby repeats a mistake, and a backup does not", () => {
  assert.equal(outcome(spread, N, "mistake").lost, Infinity);
  assert.deepEqual([outcome({ ...spread, backup: "region" }, N, "mistake").down, outcome({ ...spread, backup: "region" }, N, "mistake").lost], [4, 24]);
});
test("only a backup elsewhere shortens the loss of a region", () => {
  assert.equal(outcome({ ...spread, backup: "region" }, N, "region").down, 24);
  assert.equal(outcome({ ...spread, backup: "elsewhere" }, N, "region").down, 4);
});
test("the reader's numbers are used", () => {
  const s = step(init(), { type: "number", key: "zoneHours", value: 2 });
  assert.equal(outcome(s.setup, s.numbers, "zone").down, 2);
  assert.equal(step(s, { type: "number", key: "zoneHours", value: -1 }).numbers.zoneHours, 2);
});
