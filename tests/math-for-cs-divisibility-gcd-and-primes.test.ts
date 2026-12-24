import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  cycle, euclid, gcd, init, lcm, meeting, step, walk,
  type Action, type State,
} from "../src/playgrounds/math-for-cs-divisibility-gcd-and-primes/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

t("gcd: Euclid finds the largest common divisor, and lcm the first common multiple", () => {
  for (let a = 1; a <= 60; a++) for (let b = 1; b <= 60; b++) {
    let g = 1;
    for (let d = 1; d <= Math.min(a, b); d++) if (a % d === 0 && b % d === 0) g = d;
    assert.equal(gcd(a, b), g);
    let m = a;
    while (m % b) m += a;
    assert.equal(lcm(a, b), m);
    const rows = euclid(a, b);
    assert.equal(rows.at(-1)!.b, g);
    for (const r of rows) assert.equal(r.a, r.q * r.b + r.r);
  }
});

t("gcd: a stride visits exactly the multiples of the gcd, then repeats", () => {
  for (let n = 1; n <= 130; n++) for (let s = 1; s <= 64; s++) {
    const g = gcd(n, s), full = new Set(walk(n, s, 3 * n));
    assert.equal(full.size, n / g);
    for (const b of full) assert.equal(b % g, 0);
    assert.equal(new Set(walk(n, s, cycle(n, s))).size, cycle(n, s), "no repeat inside one cycle");
  }
  assert.deepEqual([...walk(128, 48, 8)].sort((a, b) => a - b), [0, 16, 32, 48, 64, 80, 96, 112]);
  assert.equal(cycle(125, 48), 125);
  for (let s = 1; s < 127; s++) assert.equal(cycle(127, s), 127, "a prime count works with every stride");
});

t("gcd: jobs meet exactly when the gcd divides the offset (brute force)", () => {
  for (let a = 2; a <= 24; a++) for (let b = 2; b <= 24; b++) for (let offset = 0; offset < b; offset++) {
    const m = meeting({ a, b, offset });
    const end = offset + 2 * m.every, hits: number[] = [];
    let closest = Infinity;
    for (let x = offset; x < end; x += b) {
      if (x % a === 0) hits.push(x);
      closest = Math.min(closest, x % a, a - (x % a));
    }
    assert.equal(m.first, hits[0] ?? null);
    if (hits.length > 1) assert.equal(hits[1] - hits[0], m.every);
    assert.equal(m.closest, closest);
  }
});

t("gcd: the guided path", () => {
  let s = play(init(), { type: "predict", value: "eight" }, { type: "run" });
  assert.equal(s.passes, 125);
  assert.ok(!s.revealed);
  s = play(s, { type: "n", n: 128 }, { type: "run" });
  assert.equal(s.passes, 8);
  assert.ok(s.revealed && !s.done.stride);
  assert.equal(step(s, { type: "pass" }), s);
  s = play(s, { type: "stride", stride: 49 }, { type: "run" });
  assert.ok(s.done.stride);
  assert.deepEqual(meeting(s.jobs), { g: 6, every: 36, first: 0, closest: 0 });
  s = play(s, { type: "offset", value: 3 });
  assert.ok(s.done.apart);
  assert.equal(meeting(s.jobs).closest, 3);
  s = play(s, { type: "period", job: "a", value: 11 }, { type: "offset", value: 3 }, { type: "offset", value: 4 });
  assert.ok(!s.done.coprime);
  s = play(s, { type: "offset", value: 5 });
  assert.ok(s.done.coprime);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
