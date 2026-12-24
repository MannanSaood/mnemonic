import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PARTS, crashOf, crashes, init, judge, reboot, step, sweep,
  type Action, type Part, type State,
} from "../src/playgrounds/operating-systems-crash-consistency-and-journaling/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const place = (...parts: Part[]): Action[] => parts.map((part) => ({ type: "place", part }));
const log = (...parts: Part[]): Action[] => parts.map((part) => ({ type: "log", part }));
const verdict = (s: State) => judge(reboot(crashOf(s)));
const journal: Action = { type: "mode", mode: "journal" };

test("only the inode: the file shows old data, and another file gets the same block", () => {
  const s = run(init(), ...place("inode"), { type: "crash" });
  assert.equal(s.sawInode, true);
  assert.equal(verdict(s).reads, "stale");
  assert.equal(verdict(s).agree, false);
  assert.match(verdict(s).next, /block 5 as well/);
});

test("inode and bitmap: the structures agree and the data is still wrong", () => {
  const v = verdict(run(init(), ...place("inode", "bitmap")));
  assert.equal(v.agree, true);
  assert.equal(v.good, false);
  assert.equal(v.reads, "stale");
});

test("only the bitmap leaks the block, and only the data loses the append cleanly", () => {
  assert.match(verdict(run(init(), ...place("bitmap"))).title, /lost/);
  assert.equal(verdict(run(init(), ...place("data"))).good, true);
});

test("in place 3 of 8 crashes are fine, with the journal all 16 are, without the wait 7 of 23 are not", () => {
  assert.deepEqual(sweep("plain", true), { total: 8, good: 3 });
  assert.deepEqual(sweep("journal", true), { total: 16, good: 16 });
  assert.deepEqual(sweep("journal", false), { total: 23, good: 16 });
});

test("the journal is all or nothing: the commit mark alone decides", () => {
  for (const c of crashes("journal", true)) assert.equal(judge(reboot(c)).reads, c.commit ? "both" : "one");
});

test("the wait blocks the mark until the log is complete, and the places until the mark", () => {
  let s = run(init(), journal, ...log("inode", "bitmap"), { type: "commit" }, ...place("inode"));
  assert.equal(s.commit, false);
  assert.equal(s.place.inode, false);
  s = run(s, ...log("data"), { type: "commit" }, ...place("inode"));
  assert.equal(s.commit && s.place.inode, true);
  s = run(s, ...log("data")); // take the copy back
  assert.equal(s.commit || s.place.inode, false);
});

test("without the wait, the mark can land first and recovery copies leftovers", () => {
  const s = run(init(), journal, { type: "wait", on: false }, ...log("inode", "bitmap"), { type: "commit" }, { type: "crash" });
  assert.equal(reboot(crashOf(s)).data, "junk");
  assert.equal(verdict(s).good, false);
  assert.equal(PARTS.length, 3);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
