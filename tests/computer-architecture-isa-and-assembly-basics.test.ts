import { test } from "node:test";
import assert from "node:assert/strict";
import { LINES, START_TOTAL, accesses, init, program, runOf, step, type Action, type Isa, type Place, type State } from "../src/playgrounds/computer-architecture-isa-and-assembly-basics/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go = (s: State, isa: Isa, place: Place) => run(s, { type: "isa", value: isa }, { type: "place", value: place }, { type: "run" });
const WANT = START_TOTAL + LINES.reduce((t, l) => t + l.price * l.qty, 0);

test("isa: all four versions leave the same total in memory", () => {
  for (const i of ["x86", "arm"] as Isa[]) for (const p of ["memory", "register"] as Place[]) {
    const s = go(init(), i, p);
    assert.equal(s.cpu.total, WANT, `${i} ${p}`);
    assert.equal(s.cpu.loads + s.cpu.stores, accesses(p, LINES.length));
  }
  assert.equal(WANT, 5600);
});

test("isa: scenario 1, one add with brackets reads and writes memory", () => {
  let s = init();
  for (let i = 0; i < 3; i++) s = step(s, { type: "step" });
  assert.deepEqual(s.cpu.touched, { addr: 0x110, how: "read and write" });
  assert.equal(s.cpu.total, 3400);
  assert.equal(s.cpu.executed, 3); assert.equal(s.cpu.loads, 3); assert.equal(s.cpu.stores, 1);
  assert.ok(s.done.rmw);
});

test("isa: scenario 2, more instructions and fewer memory accesses in a register", () => {
  let s = step(init(), { type: "predict", value: "more" });
  s = go(s, "x86", "memory");
  assert.equal(s.revealed, false);
  assert.equal(s.cpu.executed, 19); assert.equal(s.cpu.loads + s.cpu.stores, 12);
  s = go(s, "x86", "register");
  assert.equal(s.cpu.executed, 21); assert.equal(s.cpu.loads + s.cpu.stores, 8);
  assert.ok(s.revealed && s.done.both);
  assert.equal(step(s, { type: "predict", value: "fewer" }).prediction, "more");
});

test("isa: scenario 3, ARM64 needs more instructions for the same memory accesses", () => {
  const s = go(go(init(), "x86", "memory"), "arm", "memory");
  assert.equal(runOf(s, "arm", "memory")!.executed, 25);
  assert.equal(runOf(s, "arm", "memory")!.loads, runOf(s, "x86", "memory")!.loads);
  assert.equal(runOf(s, "arm", "memory")!.stores, runOf(s, "x86", "memory")!.stores);
  assert.ok(s.done.arm);
});

test("isa: the total stays old in memory until the last store", () => {
  let s = step(init(), { type: "place", value: "register" });
  const store = program("x86", "register").findIndex((l) => l.do.op === "store");
  while (s.cpu.pc !== store) { s = step(s, { type: "step" }); assert.equal(s.cpu.total, START_TOTAL); }
  assert.equal(s.cpu.regs.total, WANT);
  s = step(s, { type: "step" });
  assert.equal(s.cpu.total, WANT);
});

test("isa: nothing runs after ret, and reset clears everything", () => {
  const s = go(init(), "arm", "register");
  assert.equal(step(s, { type: "step" }), s);
  assert.equal(accesses("memory", 40_000_000), 160_000_000);
  assert.equal(accesses("register", 40_000_000), 80_000_002);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
