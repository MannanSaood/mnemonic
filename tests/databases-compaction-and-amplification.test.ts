import { test } from "node:test";
import assert from "node:assert/strict";
import { LAST, METERS, RULES, incoming, init, live, merge, runRule, score, step, stored, summary, type Action, type State } from "../src/playgrounds/databases-compaction-and-amplification/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const all = RULES.map((r) => score(runRule(r, LAST))!); // always, levels, sizes, never

test("compaction: each flush brings four different meters, the same for every rule", () => {
  for (let i = 0; i < LAST; i++) {
    const m = incoming(i);
    assert.equal(new Set(m).size, 4);
    assert.ok(m.every((x) => x >= 0 && x < METERS));
  }
  for (const r of RULES) assert.equal(live(runRule(r, LAST)), 48);
});

test("compaction: fewer writes always mean more files and more room", () => {
  for (let i = 1; i < all.length; i++) {
    assert.ok(all[i].written < all[i - 1].written);
    assert.ok(all[i].files > all[i - 1].files);
    assert.ok(all[i].room > all[i - 1].room);
  }
});

test("compaction: the numbers the lesson names", () => {
  const [always, levels, sizes, never] = all;
  assert.deepEqual([always.written.toFixed(1), always.files, always.room], ["9.4", 1, 1]);
  assert.deepEqual([levels.written.toFixed(1), levels.files.toFixed(1), levels.room.toFixed(1)], ["4.4", "2.0", "1.2"]);
  assert.deepEqual([sizes.written.toFixed(1), sizes.files.toFixed(1), sizes.room.toFixed(1)], ["2.5", "3.6", "1.4"]);
  assert.deepEqual([never.written, never.files, never.room.toFixed(1)], [1, 16.5, "1.8"]);
});

test("compaction: the prediction is answered by the rule that merges all", () => {
  const s = run(init(), { type: "guess", guess: "ten" }, { type: "rule", rule: "always" }, { type: "flush", times: LAST });
  assert.equal(s.revealed, true);
  assert.equal(s.store.runs.length, 1);
  assert.match(summary(s)!, /wrote each entry 9\.4 times, left 1\.0 files/);
  assert.equal(run(s, { type: "flush", times: 1 }), s);
});

test("compaction: by hand, a merge keeps the newest entry per meter and writes it again", () => {
  let s = run(init(), { type: "flush", times: 4 });
  assert.equal(s.store.runs.length, 4);
  assert.equal(s.store.written, 16);
  const meters = live(s.store);
  s = run(s, { type: "merge", id: s.store.runs[0].id });
  assert.equal(s.store.runs.length, 1);
  assert.equal(stored(s.store), meters);
  assert.equal(s.store.written, 16 + meters);
  // the newest file alone has nothing newer to merge with
  assert.equal(run(s, { type: "merge", id: s.store.runs[0].id }), s);
  assert.equal(merge(s.store, 5), s.store);
});

test("compaction: one merge at the end cleans up, and the reads before it stay expensive", () => {
  let s = run(init(), { type: "flush", times: LAST });
  s = run(s, { type: "merge", id: s.store.runs[0].id });
  assert.equal(s.store.runs.length, 1);
  const mine = score(s.store)!;
  assert.equal(mine.written, (128 + 48) / 128);
  assert.ok(mine.files > 15);
});

test("compaction: another rule gets the same data, by hand starts empty, reset starts over", () => {
  const s = run(init(), { type: "flush", times: 4 }, { type: "flush", times: 4 }, { type: "rule", rule: "sizes" });
  assert.equal(s.store.flushes, 8);
  assert.deepEqual(s.store, runRule("sizes", 8));
  assert.equal(run(s, { type: "merge", id: s.store.runs[0].id }), s);
  assert.equal(run(s, { type: "rule", rule: "hand" }).store.flushes, 0);
  assert.equal(summary(init()), null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
