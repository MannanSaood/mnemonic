import { test } from "node:test";
import assert from "node:assert/strict";
import { TRIGGER, current, init, load, old, pages, reportSees, seenBy, step, summary, type Action, type State } from "../src/playgrounds/databases-mvcc-and-snapshot-isolation/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const five: Action = { type: "update", times: 5 };

test("mvcc: with a report open, vacuum removes none of five old versions", () => {
  const s = run(init(), { type: "guess", guess: "four" }, { type: "open" }, five, { type: "vacuum" });
  assert.equal(old(s).length, 5);
  assert.equal(s.revealed, true);
  assert.equal(old(s).filter((v) => seenBy(s, v) === "report").length, 1);
  assert.equal(old(s).filter((v) => seenBy(s, v) === "nobody").length, 4);
  assert.match(summary(s)!, /leave 5 old versions.*only one/);
});

test("mvcc: the report keeps reading its first value while others move on", () => {
  const s = run(init(), { type: "open" }, five, { type: "read" });
  assert.deepEqual(s.report!.reads, [100, 100]);
  assert.equal(current(s).value, 150);
  assert.equal(reportSees(s).value, 100);
});

test("mvcc: ending the report lets vacuum clean, and the file keeps its size", () => {
  let s = run(init(), { type: "open" }, five, { type: "end" }, { type: "vacuum" });
  assert.equal(old(s).length, 0);
  assert.equal(pages(s), 2);
  s = run(s, five);
  assert.equal(pages(s), 2); // the free slots were used again
  assert.equal(current(s).value, 200);
});

test("mvcc: versions replaced before the snapshot can still go", () => {
  const s = run(init(), { type: "update", times: 3 }, { type: "open" }, { type: "update", times: 2 }, { type: "vacuum" });
  assert.equal(old(s).length, 2);
  assert.equal(reportSees(s).value, 130);
});

test("mvcc: read committed lets vacuum clean but the report's numbers change", () => {
  const s = run(init(), { type: "level", level: "rc" }, { type: "open" }, five, { type: "vacuum" }, { type: "read" });
  assert.equal(old(s).length, 0);
  assert.deepEqual(s.report!.reads, [100, 150]);
  assert.equal(s.revealed, false);
  assert.equal(step(s, { type: "level", level: "rr" }).level, "rc"); // fixed while open
});

test("mvcc: at production size the open report turns tens of megabytes into gigabytes", () => {
  assert.equal(TRIGGER, 40_050);
  const held = load(4, true), freed = load(4, false);
  assert.equal(held.peakOld, 7_200_000);
  assert.equal(held.megabytes, 1480);
  assert.equal(freed.peakOld, 60_000);
  assert.equal(freed.megabytes, 52);
  assert.equal(held.useless, held.runs);
  const s = run(init(), { type: "open" }, five, { type: "vacuum" }, { type: "hours", hours: 4 });
  assert.match(summary(s)!, /4 hours, that is 7,200,000 old versions and a 1\.5 GB table.*52 MB/);
});

test("mvcc: the file is capped, the guess locks, reset", () => {
  let s = run(init(), { type: "open" }, ...Array(6).fill(five));
  assert.equal(s.slots.length, 24);
  assert.match(s.note, /full/);
  s = run(s, { type: "vacuum" }, { type: "guess", guess: "all" });
  assert.equal(s.guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
