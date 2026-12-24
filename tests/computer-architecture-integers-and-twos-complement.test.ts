import { test } from "node:test";
import assert from "node:assert/strict";
import {
  asSigned, bits32, exactMs, fmt, hex32, human, init, laps, low32, position, predictionRevealed, store, step, sweep,
  type Action, type State,
} from "../src/playgrounds/computer-architecture-integers-and-twos-complement/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("integers: stored values match a real Int32Array and Uint32Array for every day count", () => {
  const i = new Int32Array(1), u = new Uint32Array(1);
  for (let d = 1; d <= 400; d++) {
    i[0] = u[0] = exactMs(d);
    assert.equal(store(exactMs(d), "i32"), i[0], `int32 at ${d}`);
    assert.equal(store(exactMs(d), "u32"), u[0], `uint32 at ${d}`);
    assert.equal(store(exactMs(d), "i64"), exactMs(d));
    assert.equal(laps(exactMs(d), "i32") * 2 ** 32 + i[0], exactMs(d));
  }
});

test("integers: same bits, two readings", () => {
  assert.equal(hex32(exactMs(30)), "0x9A7EC800");
  assert.equal(bits32(exactMs(30))[0], 1, "the top bit is set");
  assert.equal(low32(-1), 4294967295);
  assert.equal(asSigned(0xffffffff), -1);
  assert.equal(asSigned(0x7fffffff), 2147483647);
  assert.equal(asSigned(0x80000000), -2147483648);
  assert.equal(fmt(store(exactMs(30), "i32")), "−1,702,967,296");
  assert.equal(human(store(exactMs(30), "i32")), "−19.7 days");
  assert.ok(position(-2147483648, "i32") === 0 && position(0, "u32") === 0);
});

test("integers: scenario 1, 7 days works, 24 works, 25 and 30 delete everything", () => {
  for (const d of [7, 24]) assert.equal(sweep(d, "i32", "none").wrong, 0);
  for (const d of [25, 30]) assert.ok(sweep(d, "i32", "none").files.every((f) => f.deleted), `${d}`);
  const s = run(init(), { type: "predict", value: "month" }, { type: "sweep" });
  assert.ok(s.done.all && predictionRevealed(s));
  assert.equal(s.runs[0].wrong, 4);
  assert.equal(step(s, { type: "predict", value: "all" }).prediction, "month", "locked after the reveal");
});

test("integers: scenario 2, 50 days wraps to 7 hours and passes keep > 0", () => {
  assert.equal(sweep(30, "i32", "positive").refused, true);
  const s = run(init(), { type: "days", value: 50 }, { type: "guard", value: "positive" }, { type: "sweep" });
  assert.equal(s.runs[0].stored, 25_032_704);
  assert.equal(human(s.runs[0].stored), "7 hours");
  assert.equal(s.runs[0].refused, false);
  assert.equal(s.runs[0].wrong, 4);
  assert.ok(s.done.sneaky);
});

test("integers: scenario 3, uint32 is right to 49 days and wrong at 50", () => {
  assert.equal(sweep(30, "u32", "none").wrong, 0);
  assert.equal(sweep(49, "u32", "none").wrong, 0);
  assert.equal(store(exactMs(50), "u32"), store(exactMs(50), "i32"));
  const s = run(init(), { type: "slot", value: "u32" }, { type: "days", value: 50 }, { type: "sweep" });
  assert.ok(s.done.unsigned);
});

test("integers: scenario 4, int64 holds, checked multiply refuses every overflow and nothing else", () => {
  for (let d = 1; d <= 400; d++) {
    assert.equal(sweep(d, "i64", "none").wrong, 0);
    assert.equal(sweep(d, "i32", "checked").refused, d >= 25);
    assert.equal(sweep(d, "u32", "checked").refused, d >= 50);
  }
  const s = run(init(), { type: "slot", value: "i64" }, { type: "days", value: 90 }, { type: "sweep" });
  assert.ok(s.done.safe);
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(step(s, { type: "days", value: 9999 }).days, 400);
  assert.equal(step(s, { type: "days", value: NaN }).days, 1);
});
