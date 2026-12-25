import { test } from "node:test";
import assert from "node:assert/strict";
import { gone, init, result, step, type Action, type State } from "../src/playgrounds/data-engineering-deleting-personal-data/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const start = run(init(), { type: "run" });

test("forgetting: one deleted row leaves seven places", () => {
  assert.equal(result(start).left.length, 7);
  assert.equal(result(start).last, null);
});
test("forgetting: copies can all be cleared, with hours of work and the age of the backups", () => {
  const r = result(run(start, { type: "all" }));
  assert.deepEqual([r.left.length, r.last, r.inTime, r.minutes], [0, 31, true, 190]);
  assert.equal(gone(run(start, { type: "clear", place: "old" }), "old"), 8);
});
test("forgetting: one home is far less work and still waits for the backups", () => {
  const home = run(start, { type: "design", value: "home" }, { type: "all" }, { type: "backupDays", value: 90 });
  const r = result(home);
  assert.deepEqual([r.places, r.minutes, r.last, r.inTime], [4, 15, 91, false]);
  assert.equal(gone(home, "raw"), 0);
});
test("forgetting: without the key, backups no longer matter", () => {
  const r = result(run(start, { type: "design", value: "key" }, { type: "all" }, { type: "backupDays", value: 90 }));
  assert.deepEqual([r.last, r.inTime], [1, true]);
  assert.deepEqual(step(start, { type: "reset" }), init());
});
