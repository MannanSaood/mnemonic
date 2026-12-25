import { test } from "node:test";
import assert from "node:assert/strict";
import { REQUESTS, ROOT, WINDOWS, init, nodes, overlaps, step, summary, unsure, walk, type State } from "../src/playgrounds/algorithms-augmented-trees-and-interval-queries/model.ts";

const play = (s: State, ...open: number[]) => open.reduce((x, i) => step(x, { type: "open", i }), s);

test("the tree is ordered by start and each node knows the latest end below it", () => {
  assert.equal(nodes.length, WINDOWS.length);
  assert.ok(WINDOWS.every((w, i) => i === 0 || WINDOWS[i - 1].start < w.start));
  assert.equal(ROOT.latest, 22);
  assert.equal(Math.max(...nodes.map((n) => n.depth)), 3);
});
test("one walk answers every possible request correctly", () => {
  for (let start = 0; start < 24; start++) for (let end = start + 1; end <= 24; end++) {
    const q = { start, end }, path = walk(q);
    assert.ok(path.length <= 4);
    assert.equal(path.some((i) => overlaps(WINDOWS[i], q)), WINDOWS.some((w) => overlaps(w, q)));
  }
});
test("scenario 1: with start times only, a free slot takes 14 windows to prove", () => {
  let s = play(init(), 7, 11);
  s = step(s, { type: "answer", free: true });
  assert.ok(!s.result!.good);
  assert.match(s.result!.text, /cannot know/);
  s = step(init(), { type: "mode", mode: "start" });
  while (unsure(s.opened, "start", REQUESTS[0]).length) s = step(s, { type: "open", i: unsure(s.opened, "start", REQUESTS[0])[0].i });
  assert.equal(s.opened.length, 14);
  s = step(s, { type: "answer", free: true });
  assert.ok(s.result!.good);
  s = step(s, { type: "mode", mode: "latest" });
  s = step(play(s, 7, 11, 13, 12), { type: "answer", free: true });
  assert.ok(s.result!.good);
  assert.match(summary(s), /opened 14 of 15.*and 4 with/);
});
test("scenario 2: the clash at 8:00 is with a window that started at 3:00", () => {
  const s = step(step(init(), { type: "request", r: 1 }), { type: "tree" });
  assert.deepEqual(s.opened, [7, 3]);
  assert.match(s.result!.text, /disk migration, 3:00 to 11:00/);
});
test("a child opens only after its parent, and reset clears all", () => {
  assert.deepEqual(play(init(), 3).opened, []);
  assert.deepEqual(step(play(init(), 7), { type: "reset" }), init());
});
