import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOXES, BUSY, CUT_TICK, CUT_TOTAL, INSTRS, PROGRAM, SLOWEST, VIEW, WIRES, explain, init, instr, labels, late, need, revealed, run, step, wrong,
  type Action, type Op, type State, type Switches,
} from "../src/playgrounds/computer-architecture-logic-and-the-cpu-datapath/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const all: Switches[] = (["register", "constant"] as const).flatMap((input) => (["read", "write"] as const).flatMap((memory) =>
  (["alu", "memory", "nothing"] as const).flatMap((save) => (["plus4", "target"] as const).map((next) => ({ input, memory, save, next })))));

test("datapath: the right switches make each instruction do its job", () => {
  const go = (op: Op) => run(instr(op), instr(op).right);
  assert.equal(go("add").x5, 14);
  assert.equal(go("load").x5, 42);
  assert.deepEqual(go("store").stored, { at: 108, value: 7 });
  assert.equal(go("store").x5, null);
  assert.equal(go("branch").pc, 56);
  for (const op of ["add", "load", "store"] as const) assert.equal(go(op).pc, 44);
});

test("datapath: from an add, a load needs two switches, a store three and a branch two", () => {
  const add = instr("add").right;
  assert.deepEqual(INSTRS.map((i) => wrong(i, add).length), [0, 2, 3, 2]);
  let s = play(init(), { type: "instr", op: "load" });
  assert.equal(explain(instr("load"), s.switches).includes("107"), true);
  s = play(s, { type: "switch", name: "input", value: "constant" });
  assert.equal(run(instr("load"), s.switches).x5, 108, "the address and not the value");
  s = play(s, { type: "switch", name: "save", value: "memory" });
  assert.deepEqual(s.done, ["add", "load"]);
});

test("datapath: every other setting is explained as wrong", () => {
  for (const i of INSTRS) for (const s of all) assert.equal(explain(i, s).startsWith("Right."), wrong(i, s).length === 0, `${i.op} ${JSON.stringify(s)}`);
});

test("datapath: the slowest path sets the tick (the predict answer)", () => {
  assert.deepEqual(INSTRS.map((i) => need(i.op)), [70, 95, 85, 60]);
  assert.equal(SLOWEST, 95);
  assert.deepEqual([late(95), late(90), late(70)], [[], ["load"], ["load", "store"]]);
  assert.deepEqual([PROGRAM, BUSY, PROGRAM * SLOWEST], [10, 755, 950]);
  const s = play(init(), { type: "predict", value: "typical" }, { type: "clock", value: 95 });
  assert.equal(revealed(s), false);
  const t = play(s, { type: "clock", value: 90 }, { type: "clock", value: 95 }, { type: "predict", value: "slowest" });
  assert.ok(revealed(t));
  assert.equal(t.prediction, "typical");
});

test("datapath: cut into five stages, the slowest box sets the tick", () => {
  assert.deepEqual([CUT_TICK, 5 * CUT_TICK, CUT_TOTAL], [27, 135, 378]);
});

test("datapath: no wire runs behind a box, wires end on their boxes, and labels fit", () => {
  for (const w of WIRES) {
    const on = (id: keyof typeof BOXES, [x, y]: [number, number]) => { const b = BOXES[id]; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && (x === b.x || x === b.x + b.w || y === b.y || y === b.y + b.h); };
    assert.ok(on(w.from, w.points[0]), `${w.from}>${w.to} start`);
    assert.ok(on(w.to, w.points.at(-1)!), `${w.from}>${w.to} end`);
    for (let k = 1; k < w.points.length; k++) {
      const [ax, ay] = w.points[k - 1], [bx, by] = w.points[k];
      assert.ok(ax === bx || ay === by, "wires are straight");
      for (const [id, b] of Object.entries(BOXES)) {
        const hit = Math.max(ax, bx) > b.x && Math.min(ax, bx) < b.x + b.w && Math.max(ay, by) > b.y && Math.min(ay, by) < b.y + b.h;
        assert.ok(!hit, `${w.from}>${w.to} runs behind ${id}`);
      }
      assert.ok(Math.max(ax, bx) < VIEW.w && Math.max(ay, by) < VIEW.h);
    }
  }
  for (const i of INSTRS) for (const s of all) for (const [id, [title, sub]] of Object.entries(labels(i, s))) {
    const w = BOXES[id as keyof typeof BOXES].w;
    assert.ok(title.length * 6.7 < w - 4 && sub.length * 5.5 < w - 4, `${id}: ${title} / ${sub}`);
  }
});

test("datapath: reset restores the start", () => {
  const s = play(init(), { type: "instr", op: "store" }, { type: "clock", value: 60 }, { type: "cut" });
  assert.deepEqual(play(s, { type: "reset" }), init());
  assert.equal(play(init(), { type: "clock", value: 999 }).clock, 120);
});
