import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCKS, init, run, step, type Action, type Setup, type State } from "../src/playgrounds/computer-architecture-io-devices-dma-and-storage-hardware/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (setup: Partial<Setup>): Action => ({ type: "set", setup });
const go = (s: Partial<Setup>) => run({ disk: "ssd", depth: 1, buffers: "one", notice: "interrupt", ...s });

test("queue depth: one at a time is slow, in order and right", () => {
  const r = go({});
  assert.deepEqual([r.wrong, r.order.length], [0, BLOCKS]);
  assert.ok(r.total > 4800 && r.total < 5500);
});

test("queue depth: one buffer mixes up the blocks, own buffers do not", () => {
  assert.ok(go({ depth: 32 }).wrong > BLOCKS / 2);
  assert.equal(go({ depth: 32, buffers: "own" }).wrong, 0);
  assert.equal(go({ depth: 32 }).total, go({ depth: 32, buffers: "own" }).total);
});

test("queue depth: gains stop at the number of channels", () => {
  const t = (depth: Setup["depth"]) => go({ depth }).total;
  assert.ok(t(1) / t(8) > 6);
  assert.ok(t(8) / t(32) < 1.1);
  assert.ok(go({ depth: 32 }).waitAvg > 2 * go({ depth: 8 }).waitAvg);
});

test("queue depth: a hard disk with one arm gains nothing here", () => {
  assert.equal(go({ disk: "hdd" }).total, go({ disk: "hdd", depth: 32 }).total);
});

test("queue depth: every block is read once and no channel does two at a time", () => {
  const r = go({ depth: 16 });
  assert.equal(new Set(r.order).size, BLOCKS);
  for (let c = 0; c < 8; c++) {
    const lane = r.jobs.filter((j) => j.channel === c).sort((a, b) => a.begun - b.begun);
    for (let i = 1; i < lane.length; i++) assert.ok(lane[i].begun >= lane[i - 1].ended);
  }
});

test("queue depth: guided scenarios reach their goals", () => {
  const r: Action = { type: "run" };
  const s = play(init(), r, set({ depth: 32 }), r, set({ buffers: "own" }), r, set({ depth: 8 }), r, set({ depth: 16 }), r, set({ disk: "hdd" }), r, set({ depth: 1 }), r);
  assert.deepEqual(s.goals, { one: true, mixed: true, fast: true, flat: true, arm: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
