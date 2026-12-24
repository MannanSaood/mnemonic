import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AS_WRITTEN, IDEAL, init, simulate, solved, step,
  type State,
} from "../src/playgrounds/computer-architecture-pipelining-and-hazards/model.ts";

const LOADS_FIRST = [0, 3, 6, 1, 4, 7, 2, 5, 8];
/** Reach an order using only the move buttons. */
function arrange(st: State, target: number[]): State {
  let s = st;
  target.forEach((id, to) => {
    for (let at = s.order.indexOf(id); at > to; at--) s = step(s, { type: "move", index: at, by: -1 });
  });
  return s;
}

test("pipeline: as written, each load costs one bubble even with forwarding", () => {
  const c = simulate(AS_WRITTEN, true);
  assert.equal(IDEAL, 13);
  assert.equal(c.cycles, 16);
  assert.equal(c.bubbles, 3);
  assert.deepEqual(c.rows.map((r) => r.waits), [0, 1, 0, 0, 1, 0, 0, 1, 0]);
  assert.ok(c.correct);
});

test("pipeline: without forwarding every dependent neighbour waits two cycles", () => {
  const c = simulate(AS_WRITTEN, false);
  assert.equal(c.cycles, 25);
  assert.deepEqual(c.rows.map((r) => r.waits), [0, 2, 2, 0, 2, 2, 0, 2, 2]);
});

test("pipeline: loads first removes every bubble, with or without forwarding", () => {
  for (const f of [true, false]) {
    const c = simulate(LOADS_FIRST, f);
    assert.equal(c.cycles, IDEAL);
    assert.ok(c.correct);
  }
});

test("pipeline: a stalled instruction holds up the one behind it, and no stage is shared", () => {
  const c = simulate(AS_WRITTEN, true);
  assert.deepEqual(c.rows[1].cells.slice(0, 7), ["", "IF", "ID", "wait", "EX", "MEM", "WB"]);
  assert.deepEqual(c.rows[2].cells.slice(0, 6), ["", "", "IF", "wait", "ID", "EX"]);
  for (const order of [AS_WRITTEN, LOADS_FIRST]) for (const f of [true, false]) {
    const chart = simulate(order, f);
    for (let k = 0; k < chart.cycles; k++) for (const stage of ["IF", "ID", "EX", "MEM", "WB"]) {
      assert.ok(chart.rows.filter((r) => r.cells[k] === stage).length <= 1);
    }
  }
});

test("pipeline: moving an add above its load gives a wrong result and does not count", () => {
  const s = step(init(), { type: "move", index: 1, by: -1 });
  const c = simulate(s.order, true);
  assert.ok(!c.correct);
  assert.equal(c.out[0], 1200);
  assert.equal(s.best.cycles, 16);
});

test("pipeline: the reader can reach the perfect order with the move buttons", () => {
  let s = step(init(), { type: "forwarding", value: false });
  assert.equal(s.worst.cycles, 25);
  s = arrange(s, LOADS_FIRST);
  assert.deepEqual(s.order, LOADS_FIRST);
  assert.ok(solved(s));
  assert.equal(s.best.cycles, 13);
  assert.deepEqual(step(s, { type: "move", index: 0, by: -1 }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
