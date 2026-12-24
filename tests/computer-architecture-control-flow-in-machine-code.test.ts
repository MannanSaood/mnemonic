import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addFlags, cmpFlags, hex64, init, linesOf, loadByte, step, taken, unsigned,
  type Action, type State,
} from "../src/playgrounds/computer-architecture-control-flow-in-machine-code/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("control flow: each jump agrees with the comparison it stands for", () => {
  const xs = [-(2 ** 40), -128, -8, -1, 0, 1, 7, 8, 127, 255, 2 ** 40];
  const u = (n: number) => BigInt.asUintN(64, BigInt(n));
  for (const a of xs) for (const b of xs) {
    const f = cmpFlags(a, b);
    assert.equal(taken("jg", f), a > b, `jg ${a} ${b}`);
    assert.equal(taken("jl", f), a < b, `jl ${a} ${b}`);
    assert.equal(taken("je", f), a === b);
    assert.equal(taken("ja", f), u(a) > u(b), `ja ${a} ${b}`);
  }
});

test("control flow: signed overflow in the subtraction still gives the right answer", () => {
  const min = -(2 ** 63); // exact as a double
  const f = cmpFlags(min, 1);
  assert.deepEqual(f, { ZF: 0, SF: 0, CF: 0, OF: 1 });
  assert.equal(taken("jl", f), true, "SF alone would say greater");
  assert.deepEqual(addFlags(-1, 1), { ZF: 1, SF: 0, CF: 1, OF: 0 });
});

test("control flow: 0xFF as signed and unsigned", () => {
  assert.equal(loadByte(255, "movsx"), -1);
  assert.equal(loadByte(255, "movzx"), 255);
  assert.equal(loadByte(7, "movsx"), 7);
  assert.equal(hex64(-1), "0xFFFFFFFFFFFFFFFF");
  assert.equal(unsigned(-1), "18,446,744,073,709,551,615");
  assert.deepEqual(cmpFlags(-1, 7), { ZF: 0, SF: 1, CF: 0, OF: 0 });
});

test("control flow: scenario 1, the heartbeat passes jg and leaves the table", () => {
  let s = step(init(), { type: "predict", value: "skip" });
  assert.equal(s.revealed, false);
  s = step(s, { type: "run" });
  assert.equal(s.cpu.end, "wild");
  assert.equal(s.cpu.handled[2], 1, "the payout before it was handled");
  assert.ok(s.revealed && s.done.wild);
  assert.equal(step(s, { type: "step" }), s, "nothing runs after the end");
  assert.equal(step(s, { type: "predict", value: "through" }).prediction, "skip");
});

test("control flow: scenario 2, any one of the two fixes is enough, and so is a chain", () => {
  const a = run(init(), { type: "load", value: "movzx" }, { type: "run" });
  assert.equal(a.cpu.end, "done"); assert.equal(a.cpu.skipped, 1); assert.ok(a.done.fixLoad);
  const b = run(init(), { type: "guard", value: "ja" }, { type: "run" });
  assert.equal(b.cpu.end, "done"); assert.equal(b.cpu.skipped, 1); assert.ok(b.done.fixJump);
  const c = run(init(), { type: "dispatch", value: "chain" }, { type: "run" });
  assert.equal(c.cpu.end, "done"); assert.equal(c.cpu.skipped, 1);
});

test("control flow: scenario 3, a reversal costs 9 instructions by table and 24 by chain", () => {
  let s = run(init(), { type: "batch", value: "reversals" }, { type: "run" });
  assert.equal(s.cpu.handled[7], 3);
  const fixed = 2 + 2 + 1; // xor and jmp, the first test, ret
  assert.equal(s.cpu.executed, fixed + 3 * 9);
  s = run(s, { type: "dispatch", value: "chain" }, { type: "run" });
  assert.equal(s.cpu.executed, fixed + 3 * 24);
  assert.ok(s.done.count);
});

test("control flow: scenario 4, the loop is one backward jump, taken once per message", () => {
  const s0 = run(init(), { type: "batch", value: "normal" });
  const lines = linesOf(s0);
  const back = lines.findIndex((l) => l.op.op === "jcc" && l.op.cond === "jl");
  assert.ok(back > lines.findIndex((l) => l.label === "body"));
  let s = s0, seen = 0, taken_ = 0;
  while (s.cpu.end === "running") {
    s = step(s, { type: "step" });
    if (s.cpu.last === back) { seen++; if (s.cpu.pc < back) taken_++; }
  }
  assert.equal(seen, 3); assert.equal(taken_, 2);
  assert.deepEqual(s.cpu.handled.slice(0, 3), [1, 0, 1]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
