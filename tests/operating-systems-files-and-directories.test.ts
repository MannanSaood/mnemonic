import { test } from "node:test";
import assert from "node:assert/strict";
import { diskMb, fileOf, init, namesOf, step, sweep, type Action, type State } from "../src/playgrounds/operating-systems-files-and-directories/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const publish: Action = { type: "publish" }, read: Action = { type: "read" };
const rename: Action = { type: "way", way: "rename" };
const rm = (name: "live" | "snapshot" | "temp"): Action => ({ type: "remove", name });

test("writing in place changes the snapshot too", () => {
  const s = run(init(), publish, publish);
  assert.equal(s.snapshots.inplace, "tuesday");
  assert.equal(fileOf(s, "live")?.id, fileOf(s, "snapshot")?.id);
  assert.equal(diskMb(s), 40);
});

test("a read across an in-place publish mixes two days", () => {
  assert.equal(run(init(), read, publish, publish, read).reads[0].got, "mixed");
  assert.equal(run(init(), publish, read, read).reads[0].got, "short");
});

test("a rename leaves the open reader and the snapshot with Monday", () => {
  const s = run(init(), rename, read, publish, publish, read);
  assert.equal(s.reads[0].got, "monday");
  assert.equal(s.snapshots.rename, "monday");
  assert.equal(fileOf(s, "live")?.id, 42);
  assert.equal(run(s, read, read).reads[1].got, "tuesday");
  assert.equal(diskMb(s), 80);
});

test("every moment: 2 of 6 in place, 6 of 6 with the rename", () => {
  assert.deepEqual(sweep("inplace"), { good: 2, total: 6 });
  assert.deepEqual(sweep("rename"), { good: 6, total: 6 });
});

test("the old file goes with its last name or its last reader, whichever comes later", () => {
  const held = run(init(), rename, read, publish, publish, rm("snapshot"));
  assert.equal(namesOf(held, 41).length, 0);
  assert.equal(held.freed, 0);
  const closed = run(held, read);
  assert.equal(closed.freed, 40);
  assert.equal(closed.freedBy, "reader");
  const other = run(init(), rename, read, publish, publish, read, rm("snapshot"));
  assert.equal(other.freedBy, "name");
  assert.equal(diskMb(other), 40);
});

test("removing one of two names frees nothing, and an unnamed file cannot be opened", () => {
  const s = run(init(), rm("live"));
  assert.equal(diskMb(s), 40);
  assert.match(s.note, /another name/);
  assert.match(run(s, read).note, /cannot open/);
  assert.equal(run(s, publish).done, 0);
});

test("a publisher that dies between the steps leaves the live file whole only with the rename", () => {
  assert.equal(fileOf(run(init(), publish), "live")?.first, "nothing");
  assert.equal(fileOf(run(init(), rename, publish), "live")?.first, "monday");
  assert.equal(run(init(), rename, publish, rm("temp"), publish).done, 1);
});

test("start over keeps the results, reset clears them", () => {
  const s = run(init(), publish, publish, { type: "sweep" }, { type: "again" });
  assert.equal(s.done, 0);
  assert.equal(s.snapshots.inplace, "tuesday");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
