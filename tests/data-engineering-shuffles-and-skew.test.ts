import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, step, type Action, type State } from "../src/playgrounds/data-engineering-shuffles-and-skew/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" }, twenty: Action = { type: "machines", value: 20 };
const minutes = (s: State) => Math.round(result(s).minutes);

test("skew: doubling the machines hardly helps when one key has 40%", () => {
  assert.equal(minutes(run(init(), go)), 460);
  assert.equal(minutes(run(init(), go, twenty)), 430);
});
test("skew: with a small largest key, more machines do help", () => {
  const five: Action = { type: "share", value: 5 };
  assert.equal(minutes(run(init(), five)), 145);
  assert.equal(minutes(run(init(), five, twenty)), 98);
});
test("skew: splitting or copying gives every machine the same share", () => {
  const split = result(run(init(), go, { type: "how", value: "split" }));
  assert.equal(Math.round(split.minutes), 100);
  assert.equal(split.idle, 0);
  const copy = run(init(), go, { type: "how", value: "copy" });
  assert.equal(minutes(copy), 100);
  assert.equal(result(copy).moved, 0);
  assert.equal(result(step(copy, { type: "size", value: "large" })).fails, true);
});
test("skew: runs are remembered for one share and reset clears them", () => {
  const s = run(init(), go, twenty);
  assert.deepEqual(s.tried.map((t) => t.minutes), [460, 430]);
  assert.equal(step(s, { type: "share", value: 10 }).tried.length, 1);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
