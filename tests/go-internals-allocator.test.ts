import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CLASSES, SHIPPED, bill, block, blockOf, hasLocked, init, layout, revealed, step, type Action, type Notes, type State } from "../src/playgrounds/go-internals-allocator/model.ts";

const T = "go-internals-allocator: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const order = (s: string) => s.split("").map(Number);

// Field order, bytes of Notes, size and block size from go1.25.1 windows/amd64: the type was built with
// reflect.StructOf, and the block is the growth of MemStats.TotalAlloc per object over 400 objects,
// rounded down to a size class (the background noise was a few bytes per object).
const REAL: [string, number, number, number][] = [
  ["01234567", 0, 72, 80], ["13465027", 0, 48, 48], ["01273456", 0, 64, 64], ["72153046", 0, 64, 64], ["35720614", 0, 48, 48], ["16057423", 0, 56, 64],
  ["27054136", 0, 48, 48], ["56037142", 0, 72, 80], ["76542301", 0, 72, 80], ["25417063", 0, 56, 64], ["05176432", 0, 64, 64], ["35260417", 0, 64, 64],
  ["01234567", 32, 104, 112], ["13465027", 32, 80, 80], ["01273456", 32, 96, 96], ["54130276", 32, 88, 96], ["41532706", 32, 88, 96], ["20167534", 32, 88, 96],
  ["04526317", 32, 96, 96], ["54730126", 32, 104, 112], ["72453106", 32, 96, 96], ["50712643", 32, 88, 96], ["41052367", 32, 88, 96], ["36725014", 32, 80, 80],
  ["01234567", 200, 272, 288], ["13465027", 200, 248, 256], ["01273456", 200, 264, 288], ["65173240", 200, 272, 288], ["34567102", 200, 264, 288], ["71263504", 200, 264, 288],
  ["24563710", 200, 272, 288], ["05624371", 200, 264, 288], ["35674201", 200, 264, 288], ["73265104", 200, 272, 288], ["73654102", 200, 264, 288], ["25761034", 200, 256, 256],
  ["01234567", 976, 1048, 1152], ["13465027", 976, 1024, 1152], ["01273456", 976, 1040, 1152], ["67341250", 976, 1032, 1152], ["06345172", 976, 1040, 1152], ["40765231", 976, 1032, 1152],
  ["32754106", 976, 1032, 1152], ["46157023", 976, 1024, 1152], ["40175623", 976, 1040, 1152], ["31052476", 976, 1032, 1152], ["26541370", 976, 1040, 1152], ["54207613", 976, 1032, 1152],
];

test(T + "sizes and blocks match the real allocator for 48 layouts", () => {
  assert.equal(REAL.length, 48);
  for (const [o, notes, size, slot] of REAL) {
    const s = { order: order(o), notes: notes as Notes };
    assert.deepEqual([layout(s).size, blockOf(s).slot], [size, slot], `${o}/${notes}`);
  }
});

test(T + "one bool at the end costs 16 bytes per session", () => {
  const a = init(), b = run(a, { type: "guess", guess: 1 }, { type: "locked" });
  assert.deepEqual([layout(a.setup).size, blockOf(a.setup).slot], [64, 64]);
  assert.deepEqual([layout(b.setup).size, blockOf(b.setup).slot], [72, 80]);
  assert.equal(blockOf(b.setup).slot - blockOf(a.setup).slot, ANSWER);
  assert.equal(revealed(run(a, { type: "create" })), false, "the shipped version alone does not answer it");
  const c = run(b, { type: "create" }, { type: "guess", guess: 16 });
  assert.equal(c.guess, 1, "no second guess after the answer");
  assert.equal(bill(b.setup, 5_000_000).bytes - bill(a.setup, 5_000_000).bytes, 80_000_000);
});

test(T + "moving the bool up one place makes it free, largest first saves a class", () => {
  const b = run(init(), { type: "locked" }), up = run(b, { type: "move", index: 7, by: -1 });
  assert.deepEqual([layout(up.setup).size, blockOf(up.setup).slot], [64, 64]);
  const best = run(b, { type: "largest" });
  assert.deepEqual([layout(best.setup).size, blockOf(best.setup).slot, bill(best.setup, 5_000_000).bytes], [48, 48, 240_000_000]);
  assert.deepEqual(bill(b.setup, 5_000_000), { bytes: 400_000_000, spans: 49_020, oneIn: 102, nextGc: 800_000_000 });
});

test(T + "a smaller struct can take the same slot", () => {
  const s = { order: order("16057423"), notes: 0 as Notes };
  assert.deepEqual([layout(s).size, blockOf(s).slot, blockOf(s).spare], [56, 64, 8]);
});

test(T + "over 512 bytes with pointers there is a header", () => {
  const s = run(init(), { type: "locked" }, { type: "largest" }, { type: "notes", notes: 976 });
  const b = blockOf(s.setup);
  assert.deepEqual([b.size, b.header, b.slot, b.spare], [1024, 8, 1152, 120]);
  assert.deepEqual([block(512).header, block(512).slot], [0, 512]);
});

test(T + "every byte of the slot is accounted for", () => {
  for (const [o, notes] of REAL) {
    const s = { order: order(o), notes: notes as Notes }, l = layout(s), b = blockOf(s);
    assert.equal(l.used + l.fields.reduce((n, f) => n + f.hole, 0) + l.tail + b.header + b.spare, b.slot);
  }
  assert.equal(CLASSES.length, 38);
});

test(T + "the controls stay in range and reset works", () => {
  const s = init();
  assert.equal(step(s, { type: "move", index: 0, by: -1 }), s);
  assert.equal(step(s, { type: "move", index: 6, by: 1 }), s);
  const t = run(s, { type: "locked" }, { type: "largest" }, { type: "create" }, { type: "create" }, { type: "shipped" });
  assert.equal(t.runs.length, 1);
  assert.deepEqual(t.setup.order, [...SHIPPED, 7]);
  assert.equal(hasLocked(step(t, { type: "locked" }).setup), false);
  assert.deepEqual(step(t, { type: "reset" }), init());
});
