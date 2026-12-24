import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHUNKS, FACTORS, MAX_N, PRICES, START_CAP, TARGETS, bank, fixed, init, latest, run, scaled, step, summary,
  type Action, type Policy, type State,
} from "../src/playgrounds/algorithms-amortized-analysis/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());
const go = (n: number): Action => ({ type: "goto", n });

test("amortized: the formula agrees with a buffer that really appends", () => {
  for (const p of [{ kind: "add", chunk: 8 }, { kind: "mul", factor: 2 }, { kind: "mul", factor: 1.5 }, { kind: "mul", factor: 1.25 }] as Policy[]) {
    let cap = START_CAP, len = 0, copied = 0;
    for (let i = 1; i <= 3_000; i++) {
      let now = 0;
      if (len === cap) { now = len; cap = p.kind === "add" ? cap + p.chunk : Math.ceil(cap * p.factor); }
      copied += now; len++;
      const r = run(p, i);
      assert.deepEqual([r.cap, r.copied, r.last], [cap, copied, now], `${JSON.stringify(p)} at ${i}`);
    }
  }
});

test("amortized: a million appends, about 500 copies each against about 1", () => {
  const s = play(go(MAX_N)), f = fixed(s), m = scaled(s);
  assert.equal(Math.round(f.average), 500);
  assert.ok(m.average > 1 && m.average < 1.1);
  assert.equal(m.grows.length, 17);
  assert.equal(f.grows.length, 1_000);
  assert.equal(m.worst, 524_288, "one append copies half a million items");
  assert.ok(s.revealed && s.done.spike);
});

test("amortized: doubling never exceeds 2 copies per append, at any length", () => {
  for (let n = 1; n < 200_000; n += 37) assert.ok(run({ kind: "mul", factor: 2 }, n).copied < 2 * n);
});

test("amortized: a fixed step grows its average tenfold per decade, whatever the step", () => {
  for (const chunk of CHUNKS) {
    const a = run({ kind: "add", chunk }, 100_000).average, b = run({ kind: "add", chunk }, 1_000_000).average;
    assert.ok(b / a > 9 && b / a < 12, `${chunk}: ${b / a}`);
  }
  const s = play({ type: "chunk", chunk: 10_000 }, go(MAX_N));
  assert.equal(Math.round(fixed(s).average), 50);
  assert.ok(s.done.bigger);
});

test("amortized: until full lands on the expensive append", () => {
  const s = play({ type: "full" });
  assert.equal(s.n, 9);
  assert.equal(scaled(s).last, 8);
  assert.match(latest(s), /copied 8 items/);
  const t = step(s, { type: "full" });
  assert.equal(t.n, 17);
  assert.equal(scaled(t).last, 16);
  assert.equal(scaled(step(t, { type: "append" })).last, 0, "the next one is cheap again");
});

test("amortized: a flat price covers multiplying growth and never covers a fixed step", () => {
  const at = (factor: number, price: number) => bank(run({ kind: "mul", factor }, MAX_N), MAX_N, price).lowest;
  assert.equal(at(2, 3), 0);
  assert.ok(at(2, 2) < 0);
  assert.equal(at(1.5, 4), 0);
  assert.ok(at(1.5, 3) < 0);
  assert.ok(at(1.25, 6) >= 0, String(at(1.25, 6)));
  assert.ok(at(1.25, 4) < 0);
  for (const price of PRICES) for (const chunk of CHUNKS)
    assert.ok(bank(run({ kind: "add", chunk }, MAX_N), MAX_N, price).brokeAt !== null, `${chunk} at ${price}`);
  const s = play({ type: "factor", factor: 1.5 }, { type: "price", price: 4 }, go(MAX_N));
  assert.ok(s.done.price);
  assert.ok(!play({ type: "factor", factor: 1.5 }, { type: "price", price: 6 }, go(MAX_N)).done.price, "6 works but is not the lowest");
});

test("amortized: reserving removes every copy", () => {
  const s = play({ type: "reserve", on: true }, go(MAX_N));
  assert.equal(fixed(s).copied + scaled(s).copied, 0);
  assert.equal(scaled(s).spare, 0);
  assert.ok(s.done.none && !s.revealed);
});

test("amortized: guards, reset and every summary", () => {
  const s = play({ type: "predict", value: "1" }, go(MAX_N), { type: "predict", value: "500" });
  assert.equal(s.prediction, "1");
  assert.equal(step(s, { type: "append" }).n, MAX_N);
  assert.equal(step(s, { type: "chunk", chunk: 3 }).chunk, s.chunk);
  assert.deepEqual(step(s, { type: "reset" }), init());
  for (const n of [1, ...TARGETS]) for (const chunk of CHUNKS) for (const factor of FACTORS) for (const reserve of [true, false]) {
    const t = { ...init(), n, chunk, factor, reserve };
    assert.ok(!/NaN|undefined|Infinity/.test(summary(t) + latest(t)));
  }
});
