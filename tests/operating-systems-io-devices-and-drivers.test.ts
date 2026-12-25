import { test } from "node:test";
import assert from "node:assert/strict";
import { MODES, RATES, RING, STEPS, WINDOW, failing, init, simulate, step, windowStart, type Action, type State } from "../src/playgrounds/operating-systems-io-devices-and-drivers/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);

test("with little traffic an interrupt for each packet is nearly free", () => {
  const o = simulate("each", 10_000, true);
  assert.equal(o.handled, o.arrived);
  assert.equal(o.interrupts, o.arrived);
  assert.ok(o.free > 0.95);
  assert.equal(o.wait, 3);
});

test("at 600,000 a second the interrupts fill the core and nothing is handled", () => {
  const o = simulate("each", 600_000, true);
  assert.equal(o.handled, 0);
  assert.ok(o.onInterrupts > 0.999);
  assert.equal(o.lost, o.arrived - RING);
});

test("polling handles everything and never leaves time for the program", () => {
  for (const r of RATES) {
    const o = simulate("poll", r, true);
    assert.deepEqual([o.lost, o.interrupts, o.free], [0, 0, 0]);
    assert.ok(o.arrived - o.handled <= 1);
  }
});

test("interrupt first, then look: good at both ends", () => {
  assert.ok(simulate("mixed", 10_000, true).free > 0.95);
  for (const r of RATES) assert.ok(!failing(simulate("mixed", r, true)) && simulate("mixed", r, true).lost === 0);
  const a = simulate("mixed", 300_000, true).interrupts, b = simulate("mixed", 900_000, true).interrupts;
  assert.ok(b < a / 2, `${a} ${b}`);
});

test("without DMA the same core handles a quarter", () => {
  assert.ok(failing(simulate("each", 300_000, false)));
  for (const m of ["poll", "mixed"] as const) assert.equal(simulate(m, 900_000, false).handled, 999);
  assert.equal(simulate("poll", 900_000, true).handled, 3577);
});

test("time and packets add up", () => {
  for (const m of MODES) for (const r of RATES) for (const dma of [true, false]) {
    const o = simulate(m, r, dma);
    assert.equal(o.cells.length, STEPS);
    const left = o.arrived - o.handled - o.lost;
    assert.ok(left >= 0 && left <= RING, `${m} ${r} ${dma} ${left}`);
  }
});

test("the picture starts just before a packet", () => {
  for (const r of RATES) {
    const from = windowStart(r);
    assert.ok(from >= 0 && from + WINDOW <= STEPS);
    assert.ok(simulate("each", r, true).arrivals.includes(from + 40));
  }
});

test("state: collapse is seen once, tries are kept, reset", () => {
  const s = run(init(), { type: "guess", guess: "none" }, { type: "rate", rate: 600_000 });
  assert.ok(s.collapsed);
  const m = run(s, { type: "mode", mode: "mixed" }, { type: "dma", on: false });
  assert.equal(m.tried.length, 4);
  assert.deepEqual(step(m, { type: "reset" }), init());
});
