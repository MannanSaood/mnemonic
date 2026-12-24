import { test } from "node:test";
import assert from "node:assert/strict";
import {
  base62, init, makeKeys, revealed, space, step,
  type Action, type State,
} from "../src/playgrounds/system-design-url-shortener/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const round: Action = { type: "round" };

test("shortener: 12 clicks from 4 browsers count as 4 under 301 and 12 under 302 (the predict answer)", () => {
  const s = run(init(), round, round, round);
  assert.equal(s.clicks, 12);
  assert.equal(s.servers[301].counted, 4);
  assert.equal(s.servers[302].counted, 12);
  assert.ok(revealed(s));
});

test("shortener: after a target change, browsers that kept a 301 still go to the old page", () => {
  const s = run(init(), { type: "click", browser: 0 }, { type: "retarget" }, round);
  assert.equal(s.servers[301].wrong, 1, "only the phone had clicked before");
  assert.equal(s.servers[302].wrong, 0);
  assert.deepEqual(s.servers[301].kept, ["spring", "summer", "summer", "summer"]);
  assert.deepEqual(s.servers[302].kept, [null, null, null, null]);
});

test("shortener: one browser clicking 12 times does not reveal the prediction", () => {
  assert.equal(revealed(run(init(), ...Array(12).fill({ type: "click", browser: 1 }))), false);
});

test("shortener: base 62 and the size of the key space", () => {
  assert.equal(base62(0), "0");
  assert.equal(base62(61), "z");
  assert.equal(base62(62), "10");
  assert.equal(base62(125, 7), "0000021");
  assert.equal(space(7), 3_521_614_606_208);
});

test("shortener: short keys collide for hash and random, never for a counter", () => {
  assert.equal(makeKeys("counter", 6_000, 3).retries, 0);
  for (const m of ["hash", "random"] as const) {
    const few = makeKeys(m, 6_000, 3).retries, many = makeKeys(m, 11_000, 3).retries;
    assert.ok(few > 50 && few < 110, `n²/2d is about 75, got ${few}`);
    assert.ok(many > 2.5 * few, "nearly twice the links, over three times the collisions");
    assert.equal(makeKeys(m, 20_000, 7).retries, 0);
  }
});

test("shortener: all 100 guesses below a counter key hit; with 7 characters none hit a random or hash key", () => {
  assert.equal(makeKeys("counter", 1_000, 7).found, 100);
  assert.equal(makeKeys("hash", 20_000, 7).found, 0);
  assert.equal(makeKeys("random", 20_000, 7).found, 0);
  assert.ok(makeKeys("random", 11_000, 3).found > 0, "a short random key is guessable too");
});

test("shortener: predictions lock once revealed; links stop at the limit; reset restores", () => {
  const s = run(init(), { type: "predict", value: "12" }, round, round, round, { type: "predict", value: "4" }, { type: "length", len: 3 });
  assert.equal(s.prediction, "12");
  assert.equal(run(s, ...Array(9).fill({ type: "shorten", links: 5_000 })).links, 20_000);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
