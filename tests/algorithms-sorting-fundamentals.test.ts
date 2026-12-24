import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FILE_IDS, LARGE, SHOWN, SORT_IDS, brokenTies, cheapest, frames, init, lastFrame, makeFile, measure, runSort, step, summary, verdict, why,
  type Action, type State,
} from "../src/playgrounds/algorithms-sorting-fundamentals/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("sorting: every sort sorts every file and loses no row", () => {
  for (const f of FILE_IDS) for (const s of SORT_IDS) for (const n of [0, 1, 2, 3, 47, 300]) {
    const input = makeFile(f, n), out = runSort(s, input).rows;
    assert.deepEqual(out.map((r) => r.key), input.map((r) => r.key).sort((a, b) => a - b), `${s} ${f} ${n}`);
    assert.deepEqual(out.map((r) => r.seq).sort((a, b) => a - b), input.map((_, i) => i));
  }
});

test("sorting: a first-row pivot is quadratic on a sorted file and fine on a shuffled one", () => {
  const bad = measure("first", "sorted"), good = measure("first", "shuffled");
  assert.equal(bad.small, (1000 * 999) / 2);
  assert.equal(bad.large, (4000 * 3999) / 2);
  assert.equal(good.large, 56_907, "the number quoted in the prediction");
  assert.equal(verdict(bad), "quadratic");
  assert.equal(verdict(good), "fits");
  assert.equal(verdict(measure("random", "sorted")), "fits");
});

test("sorting: insertion takes one comparison per row on sorted data, and the late rows add little", () => {
  assert.equal(measure("insertion", "sorted").large, LARGE - 1);
  assert.ok(measure("insertion", "late").large < 2 * LARGE);
  assert.equal(verdict(measure("insertion", "shuffled")), "quadratic");
  assert.equal(cheapest("sorted"), "insertion");
  assert.equal(cheapest("late"), "insertion");
});

test("sorting: with four statuses only the merge sort is both fast and stable", () => {
  assert.deepEqual(SORT_IDS.filter((s) => verdict(measure(s, "ties")) === "fits"), ["merge"]);
  assert.equal(verdict(measure("heap", "ties")), "ties");
  assert.equal(verdict(measure("random", "ties")), "ties");
  assert.equal(verdict(measure("first", "ties")), "quadratic");
  for (const s of ["merge", "insertion"] as const) assert.equal(brokenTies(runSort(s, makeFile("ties", 500)).rows), 0);
});

test("sorting: merge fits every file, and no sort is the cheapest on all of them", () => {
  for (const f of FILE_IDS) assert.equal(verdict(measure("merge", f)), "fits");
  assert.ok(new Set(FILE_IDS.map(cheapest)).size > 1);
});

test("sorting: the bars start as the file and end sorted", () => {
  for (const f of FILE_IDS) for (const s of SORT_IDS) {
    const fr = frames(s, f);
    assert.ok(fr.length > 1 && fr.length <= 40);
    assert.deepEqual(fr[0], makeFile(f, SHOWN).map((r) => r.key));
    assert.deepEqual(fr.at(-1), [...fr[0]].sort((a, b) => a - b));
  }
});

test("sorting: the guided run reveals the prediction and ends with the reader's numbers", () => {
  let s = run(init(), { type: "predict", value: "four" }, { type: "run" });
  assert.ok(!s.revealed && s.ran && s.frame === 0);
  s = run(s, { type: "file", file: "sorted" });
  assert.equal(s.ran, null);
  s = run(s, { type: "run", instant: true });
  assert.ok(s.revealed);
  assert.equal(s.frame, lastFrame(s));
  assert.equal(step(s, { type: "predict", value: "sixteen" }).prediction, "four");
  assert.match(summary(s), /^1 of 2 runs suited.*7,998,000 comparisons.*Insertion needs 3,999.*56,907 to 7,998,000/);
});

test("sorting: guards, fill in, reset, and every sentence", () => {
  assert.equal(step(init(), { type: "frame", frame: 3 }).frame, 0);
  let s = run(init(), { type: "run" }, { type: "frame", frame: 999 });
  assert.equal(s.frame, lastFrame(s));
  s = step(s, { type: "all" });
  assert.equal(Object.keys(s.results).length, 20);
  for (const file of FILE_IDS) for (const sort of SORT_IDS) {
    const t = run(s, { type: "file", file }, { type: "sort", sort });
    assert.ok(!/NaN|undefined/.test(summary(t) + why(measure(sort, file))));
  }
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(summary(init()), "");
});
