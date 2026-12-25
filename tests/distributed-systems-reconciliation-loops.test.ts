import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOT, bootingOf, init, readyOf, step, stuck, type Action, type State } from "../src/playgrounds/distributed-systems-reconciliation-loops/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const kill = (n: number): Action => ({ type: "kill", n });
const go = (minutes: number): Action => ({ type: "run", minutes });
const restart: Action = { type: "restart" };

test("reconcile: with no trouble nobody orders anything", () => {
  const s = run(init(), go(10));
  for (const f of Object.values(s.fleets)) assert.deepEqual([f.ordered, f.deleted, f.machines.length], [0, 0, 6]);
});

test("reconcile: counting only ready machines orders eight to replace two, then deletes six", () => {
  const s = run(init(), kill(2), go(5));
  assert.equal(s.fleets.ready.ordered, 2 * BOOT);
  assert.equal(s.fleets.memory.ordered, 2);
  assert.equal(s.fleets.compare.ordered, 2);
  const t = run(s, go(8));
  assert.equal(t.fleets.ready.deleted, 6);
  assert.equal(readyOf(t, "ready"), 6);
  assert.ok(t.done.includes("swing"));
});

test("reconcile: a lost message leaves the counting controller short for good", () => {
  const s = run(init(), { type: "messages" }, kill(2), go(5));
  assert.equal(stuck(s), -2);
  assert.equal(readyOf(run(s, go(30)), "memory"), 4);
  assert.equal(readyOf(s, "compare"), 6);
  assert.ok(s.done.includes("short"));
});

test("reconcile: a restart while machines boot makes the counting controller order them twice", () => {
  const s = run(init(), kill(2), go(1), restart, go(5));
  assert.equal(s.fleets.memory.ordered, 4);
  assert.equal(stuck(s), 2);
  assert.ok(s.done.includes("extra"));
  assert.equal(s.fleets.compare.ordered, 2);
  assert.equal(s.fleets.compare.machines.length, 6);
});

test("reconcile: with a late list the comparing controller repeats orders and none is accepted twice", () => {
  const s = run(init(), { type: "late" }, kill(2), go(5));
  assert.ok(s.fleets.compare.refused > 0);
  assert.equal(s.fleets.compare.ordered, 2);
  assert.ok(run(s, go(3)).fleets.ready.ordered > 8);
  assert.ok(s.done.includes("refused"));
});

test("reconcile: whatever happens, the comparing controller is right once things are quiet", () => {
  let seed = 11;
  const rnd = (k: number) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let game = 0; game < 200; game++) {
    let s = init();
    for (let i = 0; i < 25; i++) s = step(s, [kill(1), kill(2), go(1), restart, { type: "messages" }, { type: "late" }, { type: "want", n: 1 + rnd(8) }][rnd(7)] as Action);
    s = run(s, go(12));
    assert.equal(s.fleets.compare.machines.length, s.want);
    assert.equal(bootingOf(s, "compare"), 0);
    assert.deepEqual(s.fleets.compare.machines.map((m) => m.name).sort(), Array.from({ length: s.want }, (_, i) => `render-${i}`));
  }
});

test("reconcile: the wanted number changes in all three, and limits hold", () => {
  const s = run(init(), { type: "want", n: 3 }, go(1));
  for (const f of Object.values(s.fleets)) assert.equal(f.machines.length, 3);
  assert.equal(run(s, { type: "want", n: 99 }).want, 8);
  assert.equal(run(s, go(500)).minute, 60);
  const t = run(init(), { type: "messages" }, kill(1), restart, go(6));
  assert.ok(t.done.includes("steady"));
  assert.deepEqual(run(t, { type: "reset" }), init());
});
