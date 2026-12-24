import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  DETECT, FAULTS, NODES, NOISE, bothFalse, counts, init, inside, step, trust, type Action, type State,
} from "../src/playgrounds/math-for-cs-conditional-probability-and-independence/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const base = { fault: 0.001, noise: 0.01, shared: 0.8 };

t("conditional: the numbers the lesson quotes", () => {
  near(trust(base, "one"), 0.0902, 0.0001);
  near(trust(base, "two"), 0.109, 0.0005);
  near(trust({ ...base, shared: 0 }, "two"), 0.9075, 0.0001);
  near(trust({ ...base, fault: 0.1 }, "one"), 0.917, 0.0005);
  near(trust({ ...base, shared: 0.09 }, "two"), 0.5, 0.005);
  near(bothFalse(base), 0.008, 0.00001);
  assert.deepEqual(counts(base, "one"), { broken: 10, healthy: 100 });
  assert.deepEqual(counts(base, "two"), { broken: 10, healthy: 80 });
  assert.deepEqual(counts({ ...base, shared: 0 }, "two"), { broken: 10, healthy: 1 });
  assert.deepEqual(counts(base, "all"), { broken: 10, healthy: NODES - 10 });
});

t("conditional: sharing moves the joint rate from the product to the single rate", () => {
  for (const noise of NOISE) {
    near(bothFalse({ noise, shared: 0 }), noise * noise);
    near(bothFalse({ noise, shared: 1 }), noise);
    let last = 0;
    for (let s = 0; s <= 1; s += 0.05) { const b = bothFalse({ noise, shared: s }); assert.ok(b >= last); last = b; }
  }
});

t("conditional: each alarm keeps a subset", () => {
  for (const fault of FAULTS) for (const noise of NOISE) for (const shared of [0, 0.5, 1]) {
    const r = { fault, noise, shared }, [all, one, two] = (["all", "one", "two"] as const).map((x) => inside(r, x));
    assert.ok(all.broken >= one.broken && one.broken >= two.broken && all.healthy >= one.healthy && one.healthy >= two.healthy - 1e-15);
  }
});

t("conditional: a simulated fleet agrees with the formula", () => {
  let seed = 7;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = seed; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; };
  const r = { fault: 0.01, noise: 0.05, shared: 0.5 }, common = r.noise * r.shared, own = 1 - (1 - r.noise) / (1 - common);
  const n = 400_000;
  let one = 0, two = 0, oneBroken = 0, twoBroken = 0;
  for (let i = 0; i < n; i++) {
    const broken = rnd() < r.fault, cause = rnd() < common;
    const alarm = () => (broken ? rnd() < DETECT : cause || rnd() < own);
    const a = alarm(), b = alarm();
    if (a) { one++; if (broken) oneBroken++; }
    if (a && b) { two++; if (broken) twoBroken++; }
  }
  near(oneBroken / one, trust(r, "one"), 0.01);
  near(twoBroken / two, trust(r, "two"), 0.015);
});

t("conditional: the guided path", () => {
  let s = play(init(), { type: "predict", value: "9" });
  assert.ok(!s.revealed);
  s = play(s, { type: "set", set: "one" });
  assert.ok(s.revealed && s.done.alarm);
  assert.equal(step(s, { type: "predict", value: "99" }), s);
  s = play(s, { type: "set", set: "two" });
  assert.ok(s.done.twin && !s.done.own);
  s = play(s, { type: "shared", value: 0 });
  assert.ok(s.done.own && !s.done.coin);
  s = play(s, { type: "shared", value: 0.09 });
  assert.ok(s.done.coin);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
