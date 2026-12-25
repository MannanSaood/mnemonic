import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, WORKERS, floor, init, isRun, revealed, simulate, speedup, step, type Action, type End, type Merge, type State, type Workers } from "../src/playgrounds/concurrency-work-stealing-schedulers/model.ts";

const T = "concurrency-work-stealing-schedulers: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (workers: Workers, merge: Merge, end: End = "old") => ({ workers, merge, end });

test(T + "whole merges hold 16 workers at about four times one", () => {
  assert.equal(speedup(set(16, "whole")).toFixed(1), "3.9");
  assert.equal(simulate(set(16, "whole")).span, 516);
  assert.equal(ANSWER, "4");
});
test(T + "split merges shorten the chain and let 16 workers work", () => {
  assert.equal(simulate(set(16, "split")).span, 110);
  assert.equal(speedup(set(16, "split")).toFixed(1), "11.6");
});
test(T + "the oldest task is larger, so there are fewer thefts", () => {
  const old = simulate(set(4, "whole", "old")), young = simulate(set(4, "whole", "new"));
  assert.deepEqual([old.steals, old.loot, young.steals, young.loot], [5, 256, 20, 74]);
  assert.ok(old.time < young.time);
});
test(T + "no run beats the floor, and all work gets done", () => {
  for (const w of WORKERS) for (const m of ["whole", "split"] as const) for (const e of ["old", "new"] as const) {
    const r = simulate(set(w, m, e));
    assert.ok(r.time >= floor(set(w, m, e)));
    const busy = r.spans.filter((s) => s.kind === "sort" || s.kind === "merge").reduce((n, s) => n + s.to - s.from, 0);
    assert.equal(busy, r.work);
  }
});
test(T + "the guided run", () => {
  const s = play(init(), { type: "guess", guess: "15" }, { type: "run" });
  assert.ok(revealed(s) && isRun(s) && step(s, { type: "guess", guess: "4" }).guess === "15");
  assert.equal(play(s, { type: "merge", merge: "split" }, { type: "run" }).tried.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
