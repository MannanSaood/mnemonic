import { test } from "node:test";
import assert from "node:assert/strict";
import { B_PARTS, EXPORTS, LOSING, PLACES, START, TOTAL, init, play, runMany, runOf, step, type Action, type State } from "../src/playgrounds/operating-systems-races-and-critical-sections/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);

test("only the two places between the read and the write lose counts", () => {
  const losing = PLACES.filter((p) => play(p, false).lost > 0);
  assert.deepEqual(losing, ["add", "write"]);
  assert.equal(losing.length, LOSING);
});

test("a losing switch throws away the whole slice of B", () => {
  for (const p of ["add", "write"] as const) {
    const o = play(p, false);
    assert.equal(o.lost, B_PARTS);
    assert.equal(o.count, START + 1);
    assert.equal(o.lines.filter((l) => l.bad).length, 1);
  }
});

test("every other place, and every place with the lock, reaches the total", () => {
  for (const p of PLACES) {
    if (p !== "add" && p !== "write") assert.equal(play(p, false).count, TOTAL);
    assert.equal(play(p, true).count, TOTAL);
    assert.equal(play(p, true).lines.at(-1)!.count, TOTAL);
  }
  assert.equal(play("add", true).waited, true);
  assert.equal(play("read", true).waited, false);
});

test("the shorter the loop, the more exports hang", () => {
  for (const seed of [1, 7, 99]) {
    assert.ok(runMany(10, false, seed) > 0.95 * EXPORTS); // expected 98.8%
    const mid = runMany(1000, false, seed); // expected 3.9%
    assert.ok(mid > 15 && mid < 70, String(mid));
    assert.ok(runMany(100_000, false, seed) <= 5); // expected 0.04%
    assert.equal(runMany(10, true, seed), 0);
  }
});

test("the guided path: miss, hit, reveal, run, protect, run", () => {
  let s = run(init(), { type: "guess", guess: "one" }, { type: "place", place: "work" });
  assert.equal(s.hit, false);
  s = run(s, { type: "place", place: "write" });
  assert.equal(s.hit, true);
  assert.deepEqual(s.tried, { work: 0, write: 6 });
  s = run(s, { type: "run" }, { type: "lock", on: true }, { type: "place", place: "write" }, { type: "run" });
  assert.equal(s.tried.write, 0);
  assert.ok(runOf(s, 1000, false)!.hung > 0);
  assert.equal(runOf(s, 1000, true)!.hung, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
