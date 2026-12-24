import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JOBS, SET, init, keyOf, room, runOf, seconds, simulate, step,
  type Action, type Setup, type State,
} from "../src/playgrounds/operating-systems-thrashing-and-working-sets/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const set = (setup: Partial<Setup>): Action => ({ type: "set", setup });
const base: Setup = { limit: 6, memory: "240", pattern: "rounds", gate: false };

test("six jobs take 100 s, the seventh makes the batch more than ten times slower", () => {
  const s = run(init(), { type: "run" }, set({ limit: 7 }), { type: "run" });
  const six = runOf(s, { limit: 6 })!, seven = runOf(s)!;
  assert.equal(Math.round(seconds(six)), 100);
  assert.equal(Math.round(six.busy * 100), 72);
  assert.equal(six.faults, 0);
  assert.equal(Math.round(seconds(seven) / 60), 29);
  assert.equal(Math.round(seven.busy * 100), 4);
  assert.ok(seven.sample.every((j) => j.has >= 33 && j.has < SET)); // nearly all of each set is there
});

test("while the sets fit, more jobs never make the batch slower", () => {
  for (const memory of ["240", "320"] as const) {
    let before = Infinity;
    for (let limit = 1; limit <= room(memory); limit++) {
      const r = simulate({ ...base, memory, limit });
      assert.equal(r.faults, 0);
      assert.ok(r.steps <= before);
      before = r.steps;
    }
    assert.ok(simulate({ ...base, memory, limit: room(memory) + 1 }).steps > 10 * before);
  }
});

test("with random use the same jobs slow down step by step", () => {
  const t = [6, 7, 8, 10].map((limit) => Math.round(seconds(simulate({ ...base, pattern: "jumps", limit }))));
  assert.deepEqual(t, [100, 136, 168, 323]);
});

test("the gate runs only as many as fit, whatever the limit is", () => {
  const r = simulate({ ...base, limit: 10, gate: true });
  assert.equal(r.atOnce, 6);
  assert.equal(r.steps, simulate(base).steps);
  assert.equal(simulate({ ...base, limit: 10, gate: true, memory: "320" }).atOnce, 8);
});

test("the limit stays between 1 and 10, a sweep fills every value, reset clears", () => {
  let s = run(init(), set({ limit: 0 }));
  assert.equal(s.setup.limit, 1);
  s = run(s, set({ limit: 11, pattern: "jumps" }), { type: "sweep" });
  assert.equal(s.setup.limit, 10);
  assert.equal(Object.keys(s.runs).length, 10);
  assert.equal(s.last, keyOf(s.setup));
  assert.ok(Object.values(s.runs).every((r) => r.steps > 0 && r.atOnce <= JOBS));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
