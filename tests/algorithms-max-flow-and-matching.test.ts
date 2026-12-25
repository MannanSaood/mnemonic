import { test } from "node:test";
import assert from "node:assert/strict";
import { ROOM, canOf, findChain, greedy, init, load, openShifts, step, summary, type State } from "../src/playgrounds/algorithms-max-flow-and-matching/model.ts";

/** The most shifts any plan can fill, by trying all of them. */
function most(can: readonly (readonly number[])[], s = 0, room = [...ROOM]): number {
  if (s === can.length) return 0;
  let best = most(can, s + 1, room);
  for (const p of can[s]) if (room[p]) { room[p]--; best = Math.max(best, 1 + most(can, s + 1, room)); room[p]++; }
  return best;
}
const valid = (s: State) => s.who.every((p, i) => p === null || canOf(s.strict)[i].includes(p)) && ROOM.every((r, p) => load(s.who, p) <= r);

test("first come, first served leaves Saturday open although a full plan exists", () => {
  assert.deepEqual(greedy(canOf(false)), [0, 0, 2, 2, 3, null]);
  assert.equal(most(canOf(false)), 6);
  assert.equal(most(canOf(true)), 5);
});
test("scenario 1: one chain of three changes fills the week", () => {
  const s = step(init(), { type: "chain" });
  assert.ok(valid(s));
  assert.equal(openShifts(s).length, 0);
  assert.equal(s.chain!.length, 3);
  assert.match(s.note, /^Sat goes to Ana, (Mon|Tue) moves from Ana to Cy, Thu moves from Cy to Bo\.$/);
  assert.match(summary(s), /chain of 3 changes/);
});
test("scenario 2: the reader can do it by hand, and rules are kept", () => {
  let s = step(step(init(), { type: "shift", s: 5 }), { type: "person", p: 0 });
  assert.match(s.note, /no room/);
  for (const [sh, p] of [[3, 1], [0, 2], [5, 0]] as const) s = step(step(s, { type: "shift", s: sh }), { type: "person", p });
  assert.ok(valid(s) && s.revealed);
  assert.match(summary(s), /with 3 changes/);
});
test("scenario 3: with the new rule the failed search names the bottleneck", () => {
  let s = step(init(), { type: "strict" });
  while (openShifts(s).length && !s.stuck) s = step(s, { type: "chain" });
  assert.equal(openShifts(s).length, 1);
  assert.deepEqual(s.stuck!.people, [0, 2, 3]);
  assert.equal(s.stuck!.shifts.length, 6);
  assert.match(summary(s), /room for 5/);
  for (const sh of s.stuck!.shifts) for (const p of canOf(true)[sh]) assert.ok(s.stuck!.people.includes(p));
});
test("a chain is found from every partial plan exactly when one more shift can be filled", () => {
  for (const strict of [false, true]) {
    const can = canOf(strict), best = most(can);
    const walk = (who: (number | null)[], i: number) => {
      if (i === can.length) {
        const filled = who.filter((p) => p !== null).length;
        const any = who.some((p, x) => p === null && "chain" in findChain(can, who, x));
        assert.equal(any, filled < best);
        return;
      }
      walk([...who, null], i + 1);
      for (const p of can[i]) if (load(who, p) < ROOM[p]) walk([...who, p], i + 1);
    };
    walk([], 0);
  }
});
