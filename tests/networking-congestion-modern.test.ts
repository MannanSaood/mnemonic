import { test } from "node:test";
import assert from "node:assert/strict";
import { BUFFERS, init, LIMIT, simulate, step, TRIPS, BASE, type Action, type Setup, type State } from "../src/playgrounds/networking-congestion-modern/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (change: Partial<Setup>): Action => ({ type: "set", change });
const of = (change: Partial<Setup>) => simulate(run(init(), set(change)));

test("congestion-modern: twice the buffer means slower payments and the same upload", () => {
  const before = simulate(init());
  const s = run(init(), { type: "predict", value: "slow" }, set({ buffer: 1024 }));
  const after = simulate(s);
  assert.equal(s.revealed, true);
  assert.ok(after.typical > 1.7 * before.typical);
  assert.equal(after.speed, before.speed);
  assert.ok(before.worst < LIMIT && after.typical > LIMIT);
});

test("congestion-modern: with CUBIC the delay follows the buffer, at every size", () => {
  const typical = BUFFERS.map((buffer) => simulate({ ...init(), buffer }).typical);
  for (let i = 1; i < typical.length; i++) assert.ok(typical[i] > typical[i - 1]);
});

test("congestion-modern: a BBR sender leaves the buffer nearly empty and the line nearly full", () => {
  for (const buffer of [512, 1024, 2048]) {
    const r = of({ buffer, sender: "bbr" });
    assert.ok(r.worst <= 1.25 * TRIPS * BASE + 1);
    assert.ok(r.speed > 0.97 * 2.5);
  }
});

test("congestion-modern: BBR loses more than CUBIC in a very small buffer", () => {
  assert.ok(of({ buffer: 32, sender: "bbr" }).lost > 10 * of({ buffer: 32 }).lost);
});

test("congestion-modern: one CUBIC upload is enough to spoil the queue for BBR", () => {
  assert.ok(of({ buffer: 1024, sender: "bbr", other: true }).typical > LIMIT);
});

test("congestion-modern: FQ-CoDel protects payments from any sender and any buffer", () => {
  for (const buffer of BUFFERS) for (const sender of ["cubic", "bbr"] as const) for (const other of [true, false]) {
    const r = simulate({ buffer, sender, other, queue: "fq", ecn: false });
    assert.ok(r.worst < 1.1 * TRIPS * BASE, `${buffer} ${sender} ${other}`);
    assert.ok(r.speed > 0.9 * 2.5);
  }
});

test("congestion-modern: ECN replaces the lost packets, and a plain queue cannot mark", () => {
  const drop = of({ queue: "fq" }), mark = of({ queue: "fq", ecn: true });
  assert.ok(drop.lost > 0);
  assert.equal(mark.lost, 0);
  assert.equal(mark.marked, drop.lost);
  assert.equal(run(init(), set({ ecn: true })).ecn, false);
  assert.equal(run(init(), set({ queue: "fq", ecn: true }), set({ queue: "plain" })).ecn, false);
});

test("congestion-modern: prediction locks, tries are kept once, reset", () => {
  const s = run(init(), set({ buffer: 1024 }), { type: "predict", value: "faster" }, set({ buffer: 512 }), set({ buffer: 1024 }));
  assert.equal(s.prediction, null);
  assert.equal(s.tried.length, 2);
  assert.equal(run(init(), set({ buffer: 777 })).buffer, 512);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
