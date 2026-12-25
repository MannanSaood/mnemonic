import { test } from "node:test";
import assert from "node:assert/strict";
import { RIGHT, SOURCE, execute, init, loadsFirst, schedule, step, time, type Action, type State } from "../src/playgrounds/compilers-instruction-scheduling/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run: Action = { type: "run" };

test("scheduling: source order takes 22 cycles and is right", () => {
  assert.equal(time(SOURCE, "in").total, 22);
  assert.deepEqual(RIGHT, { total: 150, fee: 300, points: 8 });
});

test("scheduling: loads first reads the old total", () => {
  assert.deepEqual(execute(loadsFirst()), { total: 150, fee: 160, points: 8 });
  assert.ok(time(loadsFirst(), "in").total < 22);
});

test("scheduling: the compiler's order takes 16 cycles and is right", () => {
  const o = schedule();
  assert.deepEqual(o, [1, 7, 2, 8, 9, 3, 4, 5, 6]);
  assert.equal(time(o, "in").total, 16);
  assert.deepEqual(execute(o), RIGHT);
});

test("scheduling: no correct order is faster than the chain", () => {
  const mix = (a: number[], b: number[]): number[][] => (!a.length ? [b] : !b.length ? [a] : [...mix(a.slice(1), b).map((r) => [a[0], ...r]), ...mix(a, b.slice(1)).map((r) => [b[0], ...r])]);
  const all = mix([1, 2, 3, 4, 5, 6], [7, 8, 9]);
  assert.equal(all.length, 84);
  assert.equal(Math.min(...all.map((o) => time(o, "in").total)), 16);
});

test("scheduling: an out-of-order CPU needs no help", () => {
  assert.equal(time(SOURCE, "out").total, 16);
});

test("scheduling: guided scenarios reach their goals", () => {
  let s = play(init(), { type: "preset", which: "loads" }, run);
  assert.equal(s.goals.wrong, true);
  assert.equal(s.best, null);
  s = play(s, { type: "preset", which: "source" }, run, { type: "press", id: 7 }, { type: "press", id: 2 }, run);
  assert.equal(s.goals.better, true);
  assert.equal(s.goals.best, false);
  s = play(s, { type: "press", id: 8 }, { type: "press", id: 3 }, { type: "press", id: 9 }, { type: "press", id: 3 }, run);
  assert.equal(s.goals.best, true);
  assert.equal(s.best, 16);
  s = play(s, { type: "preset", which: "source" }, { type: "cpu", cpu: "out" }, run);
  assert.equal(s.goals.ooo, true);
  assert.deepEqual(play(s, { type: "press", id: 1 }, { type: "end" }).order.at(-1), 1);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
