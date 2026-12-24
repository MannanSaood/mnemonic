import { test } from "node:test";
import assert from "node:assert/strict";
import { ceiling, desired, disrupt, init, simulate, step, type Settings, type State } from "../src/playgrounds/kubernetes-autoscaling-and-disruption/model.ts";

const d = init().settings;
const play = (patch: Partial<Settings> = {}): State => step(step(init(), { type: "set", patch }), { type: "run" });

test("the formula: ratio of use to target, rounded up, with a dead zone of 10%", () => {
  const s = { ...d, request: 1000, target: 60 };
  assert.equal(desired(4, 4, 0, 900, s), 6);
  assert.equal(desired(4, 4, 0, 650, s), 4);
  assert.equal(desired(4, 4, 0, 300, s), 2);
});

test("pods without a measurement count as 0% when scaling up", () => {
  assert.equal(desired(7, 3, 4, 1000, d), 9);
  assert.equal(desired(12, 3, 9, 1000, d), 12);
});

test("defaults: 45 s without help and 4500 lost payments", () => {
  const r = play().run!;
  assert.deepEqual([r.before, r.firstHelp, r.lost, r.peak], [3, 45, 4500, 12]);
});

test("one more pod from the start loses nothing", () => {
  const s = play({ min: 4 });
  assert.equal(s.run!.lost, 0);
  assert.ok(s.found.smooth);
});

test("a request larger than the process can use keeps the autoscaler still", () => {
  const s = play({ request: 1500 });
  assert.equal(ceiling(s.settings), 67);
  assert.equal(s.run!.peak, 3);
  assert.equal(s.run!.lost, 42000);
  assert.ok(s.found.blind);
});

test("a smaller request means more pods before the spike", () => {
  const r = play({ request: 250 }).run!;
  assert.deepEqual([r.before, r.lost], [6, 0]);
});

test("scaling down waits for the stabilisation window of 300 s", () => {
  const f = simulate(d).frames;
  assert.equal(f.find((x) => x.t === 775)!.pods, 12);
  assert.equal(f.find((x) => x.t === 780)!.pods, 3);
});

test("a zero budget blocks the drain, a budget of one makes it gradual, none takes the whole node", () => {
  const zero = disrupt("drain", "zero", 6, 30), one = disrupt("drain", "one", 6, 30), none = disrupt("drain", "none", 6, 30);
  assert.deepEqual([zero.done, zero.lowest], [false, 6]);
  assert.deepEqual([one.done, one.lowest, one.seconds], [true, 5, 60]);
  assert.deepEqual([none.lowest, none.seconds], [4, 30]);
});

test("a crash ignores every budget", () => {
  for (const b of ["zero", "one", "none"] as const) assert.equal(disrupt("crash", b, 6, 30).lowest, 4);
  assert.ok(step(init(), { type: "disrupt", event: "crash" }).found.ignored);
});
