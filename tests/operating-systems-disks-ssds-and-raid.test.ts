import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BATCH, DISKS, ROWS, SLOTS, batch, compared, init, layout, newDevice, newRaid, parityDisk, readable, recover, save, step, xor,
  type Action, type State,
} from "../src/playgrounds/operating-systems-disks-ssds-and-raid/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const kill = (disk: number): Action => ({ type: "kill", disk });
const ten: Action = { type: "save", times: 10 };

test("a scattered batch moves the arm eight times, a run once", () => {
  const a = save(newDevice(), "scattered", 1), b = save(newDevice(), "run", 1);
  assert.equal(a.hdd.moves, 8);
  assert.equal(b.hdd.moves, 1);
  assert.ok(a.hdd.ms > 5 * b.hdd.ms, `${a.hdd.ms} against ${b.hdd.ms}`);
});

test("the SSD copies pages for scattered writes and none for runs", () => {
  const a = save(newDevice(), "scattered", 10).ssd, b = save(newDevice(), "run", 10).ssd;
  assert.equal(a.written, 80);
  assert.equal(b.written, 80);
  assert.ok(a.copied > 20, String(a.copied));
  assert.equal(b.copied, 0);
  assert.ok(a.erased > b.erased, `${a.erased} against ${b.erased}`);
});

test("every slot stays live exactly once, whatever the pattern", () => {
  for (const p of ["scattered", "run"] as const) for (let n = 1; n <= 40; n++) {
    const live = save(newDevice(), p, n).ssd.blocks.flat().filter((x) => x?.live).map((x) => x!.slot).sort((x, y) => x - y);
    assert.deepEqual(live, Array.from({ length: SLOTS }, (_, i) => i));
  }
});

test("batches are eight different slots", () => {
  for (let n = 0; n < 30; n++) for (const p of ["scattered", "run"] as const) assert.equal(new Set(batch(p, n)).size, BATCH);
});

test("the prediction is revealed once both patterns saved 80 receipts", () => {
  const half = run(init(), ten);
  assert.equal(compared(half), false);
  assert.equal(compared(run(half, { type: "pattern", pattern: "run" }, ten)), true);
});

test("the parity moves over the disks, and each row adds up to zero", () => {
  assert.deepEqual([0, 1, 2].map(parityDisk), [3, 2, 1]);
  for (const row of layout("today")!) assert.equal(xor(row), 0);
});

test("one dead disk can be worked out from the others, two cannot", () => {
  for (let d = 0; d < DISKS; d++) {
    const r = { ...newRaid(), dead: [d] };
    assert.equal(readable(r), true);
    for (let row = 0; row < ROWS; row++) assert.equal(recover(r, row, d), layout("today")![row][d]);
  }
  const two = run(init(), kill(0), kill(2)).raid;
  assert.equal(readable(two), false);
  assert.equal(recover(two, 0, 0), null);
  assert.equal(two.lost, 1);
  assert.match(run(init(), kill(0), kill(2), { type: "rebuild" }).raid.note, /Not possible/);
});

test("a rebuild brings back a disk, and never a deleted file", () => {
  assert.deepEqual(run(init(), kill(1), { type: "rebuild" }).raid.dead, []);
  const gone = run(init(), { type: "delete" }, { type: "rebuild" }).raid;
  assert.equal(readable(gone), false);
  assert.match(gone.note, /nothing to work out/);
});

test("the backup brings the file back without today's change", () => {
  const r = run(init(), { type: "delete" }, { type: "restore" }).raid;
  assert.equal(readable(r), true);
  assert.notDeepEqual(layout(r.file), layout("today"));
  assert.equal(readable(run(init(), kill(0), kill(1), { type: "restore" }).raid), true);
});
