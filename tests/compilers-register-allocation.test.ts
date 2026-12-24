import { test } from "node:test";
import assert from "node:assert/strict";
import { CLASH, CODE, VALUES, allocate, assign, cost, fewest, firstCome, inMemory, init, pressure, step, total, type Action, type State, type ValueId } from "../src/playgrounds/compilers-register-allocation/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());

test("registers: the busiest point needs six, although there are nine values", () => {
  const p = pressure([]);
  assert.equal(Math.max(...p), 6);
  assert.equal(p.indexOf(6), 5); // after line 6
  assert.notEqual(assign([], 6), null);
  assert.equal(assign([], 5), null);
});

test("registers: a value the loop needs again stays alive to the end of the loop", () => {
  // p is last read on line 9, and line 5 reads it on the next turn
  assert.equal(CLASH.p.has("n"), true);
  assert.equal(pressure(VALUES.filter((v) => v !== "p")).slice(0, 11).every((x) => x === 1), true);
  assert.equal(CLASH.price.has("line"), false);
});

test("registers: what a value costs depends on the loop", () => {
  assert.equal(cost("ship", 10), 2);
  assert.equal(cost("ship", 50000), 2);
  assert.equal(cost("tax", 1000), 2000);
  assert.equal(cost("p", 1000), 3001);
});

test("registers: no method gives clashing values one register", () => {
  for (let k = 1; k <= 7; k++) for (const w of [allocate(k), firstCome(k), assign(["ship", "tax", "total"], k) ?? {}])
    for (const a of VALUES) for (const b of CLASH[a]) if (w[a] !== undefined) assert.notEqual(w[a], w[b], `${a} ${b} ${k}`);
});

test("registers: the clash graph reaches the best result here with three to six, and order of appearance does not", () => {
  const graph = [3, 4, 5, 6].map((k) => total(inMemory(allocate(k)), 1000));
  assert.deepEqual(graph, [4004, 2002, 2, 0]);
  assert.deepEqual([3, 4, 5, 6].map((k) => fewest(k, 1000)), graph);
  assert.deepEqual([3, 4, 5, 6].map((k) => total(inMemory(firstCome(k)), 1000)), [9007, 7005, 4005, 2005]);
  for (const t of [10, 50000]) for (const k of [3, 4, 5, 6]) assert.equal(total(inMemory(allocate(k)), t), fewest(k, t));
});

test("registers: a choice fits exactly when no point needs more than k", () => {
  for (let bits = 0; bits < 512; bits++) {
    const memory = VALUES.filter((_, i) => bits & (1 << i));
    for (const k of [3, 4, 5, 6]) assert.equal(assign(memory, k) !== null, Math.max(...pressure(memory)) <= k);
  }
});

test("registers: guided scenarios reach their goals", () => {
  const put = (id: ValueId): Action => ({ type: "toggle", id });
  let s = play({ type: "try" });
  assert.equal(s.fits, false);
  s = [put("ship"), { type: "try" } as Action].reduce(step, s);
  assert.equal(s.goals.cheap, true);
  assert.equal(s.seen.yours, 2);
  s = [put("ship"), put("tax"), { type: "try" } as Action].reduce(step, s);
  assert.equal(s.goals.dear, true);
  assert.equal(s.seen.yours, 2000);
  s = [{ type: "k", k: 4 } as Action, put("ship"), { type: "try" } as Action].reduce(step, s);
  assert.equal(s.goals.best4, true);
  assert.equal(s.seen.yours, 2002);
  s = [{ type: "k", k: 6 } as Action, put("ship"), put("tax"), { type: "try" } as Action, { type: "method", method: "first" } as Action].reduce(step, s);
  assert.equal(s.goals.reuse, true);
  assert.deepEqual(s.seen, { yours: 0, first: 2005, graph: null });
});

test("registers: moving due or points does not help, because they are not needed at the busiest point", () => {
  assert.equal(assign(["due", "points"], 5), null);
  assert.equal(CODE.length, 14);
});
