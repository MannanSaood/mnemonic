import { test } from "node:test";
import assert from "node:assert/strict";
import { averageMb, files, init, step, timing, time, type Action, type State } from "../src/playgrounds/data-engineering-partitions-and-small-files/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("partitions: a file a minute makes opening the main work, merging turns it around", () => {
  const s = run(init(), { type: "run" });
  assert.equal(files(s), 525_600);
  const y = timing(s, "year");
  assert.ok(y.open / y.total > 0.9);
  assert.equal(time(y.total), "9 min");
  const c = step(s, { type: "compact", on: true }), z = timing(c, "year");
  assert.equal(files(c), 1460);
  assert.ok(z.open / z.total < 0.1);
  assert.equal(time(z.total), "20 s");
  assert.ok(c.worst > 20 * c.best);
});
test("partitions: by day helps the day and nothing else", () => {
  const s = run(init(), { type: "compact", on: true });
  assert.equal(timing(s, "day").opened, 4);
  assert.equal(timing(s, "customer").opened, files(s));
  const none = step(s, { type: "key", value: "none" });
  assert.ok(timing(none, "day").opened > 1000);
});
test("partitions: by customer, one customer is quick and the year is slower than with no folders at all", () => {
  const by = run(init(), { type: "every", value: "day" }, { type: "key", value: "customer" });
  const none = step(by, { type: "key", value: "none" });
  assert.ok(files(by) > 50e6);
  assert.ok(timing(by, "year").total > 100 * timing(none, "year").total);
  const merged = step(by, { type: "compact", on: true });
  assert.equal(files(merged), 200_000);
  assert.equal(timing(merged, "customer").opened, 1);
  assert.ok(averageMb(merged) < 4);
  assert.ok(timing(merged, "year").total > 5 * timing(step(none, { type: "compact", on: true }), "year").total);
});
test("partitions: by hour with a daily write touches 24 folders, reset", () => {
  assert.equal(files(run(init(), { type: "key", value: "hour" }, { type: "every", value: "day" })), 365 * 24);
  assert.equal(run(init(), { type: "customers", value: 9 }).customers, 3);
  assert.deepEqual(step(run(init(), { type: "run" }), { type: "reset" }), init());
});
