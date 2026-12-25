import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VERSIONS, canRun, finished, forgotten, init, machine, orders, quietCalls, run, step,
  type Action, type State, type Version,
} from "../src/playgrounds/operating-systems-locks-and-atomic-instructions/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go = (s: State, ...who: number[]) => who.reduce((x, w) => step(x, { type: "step", who: w }), s);
const start = (version: Version) => play(init(), { type: "version", version }, { type: "setup" });

test("setup: A holds the lock, B and C sleep", () => {
  for (const v of VERSIONS) {
    const s = start(v);
    assert.deepEqual(s.pc, ["unlock", "asleep", "asleep"]);
    assert.deepEqual(s.queue, [1, 2]);
    assert.equal(s.word, v === "always" ? 1 : 2);
  }
});

test("a woken thread that writes 1 leaves C asleep beside a free lock", () => {
  // A frees and wakes B, B takes the lock with a 1, B frees it.
  const s = go(start("restart"), 0, 0, 1, 1);
  assert.equal(forgotten(s), true);
  assert.equal(s.word, 0);
  assert.deepEqual(s.pc, ["done", "done", "asleep"]);
  assert.deepEqual(s.forgotIn, ["restart"]);
});

test("a woken thread that keeps the 2 wakes C, and C makes one call for nothing", () => {
  const s = go(start("keep"), 0, 0, 1, 1, 1, 2, 2, 2);
  assert.equal(finished(s), true);
  assert.equal(s.empty, 1);
  assert.equal(s.calls, 5); // two sleeps, three wakes
  assert.equal(s.calledFor.keep, 5);
});

test("only the version that writes 1 has orders that forget a thread", () => {
  assert.equal(orders("keep").bad, 0);
  assert.equal(orders("always").bad, 0);
  assert.deepEqual(orders("restart"), { all: 22842, bad: 60 });
});

test("never two holders, in any version and any random order", () => {
  let x = 7;
  for (let k = 0; k < 600; k++) for (const v of VERSIONS) {
    let m = machine();
    while (!finished(m) && !forgotten(m)) {
      x = (x * 48271) % 2147483647;
      if (canRun(m, x % 3)) m = run(m, v, x % 3).m;
      const holders = m.pc.filter((p) => p === "unlock").length;
      assert.ok(holders <= 1);
      assert.equal(m.word !== 0, holders === 1 );
    }
  }
});

test("alone, a lock with a mark never calls the kernel", () => {
  assert.deepEqual(VERSIONS.map((v) => quietCalls(v, 1000)), [0, 0, 1000]);
});

test("changing the version keeps what was found, reset clears it", () => {
  const s = play(go(start("restart"), 0, 0, 1, 1), { type: "version", version: "keep" });
  assert.deepEqual(s.forgotIn, ["restart"]);
  assert.deepEqual(s.pc, ["try", "try", "try"]);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
