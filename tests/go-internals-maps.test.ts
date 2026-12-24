import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS, MAX_KEYS, advance, everyOrder, init, limit, raceDone, raceStart, stale, step, walk, type Action, type State, type Who } from "../src/playgrounds/go-internals-maps/model.ts";

const run = (acts: Action[], from: State = init()) => acts.reduce(step, from);
const times = (n: number, a: Action): Action[] => Array.from({ length: n }, () => a);

test("one group takes 8 entries, a table is full at 7/8", () => {
  assert.deepEqual([limit(8), limit(16), limit(32), limit(64)], [8, 14, 28, 56]);
});

test("the ninth insert moves every entry, so the held address is stale", () => {
  const eight = run(times(2, { type: "insert" }));
  assert.equal(eight.slots.length, 8);
  assert.ok(!stale(eight));
  const nine = step(eight, { type: "insert" });
  assert.deepEqual([nine.slots.length, nine.moved, nine.table], [16, 8, 2]);
  assert.ok(stale(nine) && nine.found.stale);
  assert.ok(!stale(step(nine, { type: "hold", key: "acme" })));
});

test("every key is present exactly once at every size", () => {
  let s = init();
  while (s.used < MAX_KEYS) {
    s = step(s, { type: "insert" });
    assert.deepEqual(s.slots.filter((k) => k !== null).sort(), KEYS.slice(0, s.used).sort());
  }
  assert.equal(s.slots.length, 64);
  assert.equal(s.moved, 8 + 14 + 28);
  assert.equal(step(s, { type: "insert" }), s);
});

test("range visits every entry once and the start slot changes the order", () => {
  const s = run(times(3, { type: "range" }));
  assert.ok(s.found.orders);
  for (const r of s.ranges) assert.deepEqual([...r.keys].sort(), KEYS.slice(0, 6).sort());
  assert.deepEqual(walk(["a", null, "b", "c"], 2), ["b", "c", "a"]);
});

test("a second writer that starts in the middle of a write is caught at its first step", () => {
  const s = run([{ type: "advance", who: "A" }, { type: "advance", who: "A" }, { type: "advance", who: "B" }]);
  assert.equal(s.race.fatal, "B");
  assert.ok(s.found.fatal);
});

test("two writers that both pass the first check are caught by the second", () => {
  let r = raceStart(false);
  for (const w of ["A", "B", "A", "B", "A", "B", "A", "B", "A"] as Who[]) r = advance(r, w);
  assert.equal(r.slots.filter((k) => k !== null).length, 1, "one entry was lost before anyone noticed");
  assert.equal(r.fatal, "A");
});

test("over all orders most crash; with the mutex none does and both entries survive", () => {
  const free = everyOrder(false);
  assert.equal(free.orders, 252);
  assert.ok(free.fatal > 200, String(free.fatal));
  assert.equal(free.lost, 0);
  const locked = everyOrder(true);
  assert.deepEqual([locked.fatal, locked.lost], [0, 0]);
  assert.equal(locked.orders, 2);
});

test("with the mutex the second writer waits", () => {
  const s = run([{ type: "mutex", on: true }, { type: "advance", who: "A" }, { type: "advance", who: "B" }]);
  assert.equal(s.race.pc.B, 0);
  const done = run([...times(5, { type: "advance", who: "A" }), ...times(5, { type: "advance", who: "B" })], s);
  assert.ok(raceDone(done.race) && done.race.fatal === null && done.found.safe);
});
