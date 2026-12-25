import { test } from "node:test";
import assert from "node:assert/strict";
import { ENOUGH, TOPICS, grade, harm, init, passes, step, total } from "../src/playgrounds/ai-engineering-running-llm-features/model.ts";

const near = (a: number, b: number, e = 0.001) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("running: the total moves a point while one topic falls 35", () => {
  near(TOPICS.reduce((n, t) => n + t.share, 0), 1);
  near(total("old"), 0.9377);
  near(total("next"), 0.9281);
});

test("running: a sample by traffic has too few warranty answers, an even one shows the fall", () => {
  const rare = grade(50, false)[4];
  assert.equal(rare.n, 4);
  assert.ok(!rare.enough);
  const even = grade(100, true)[4];
  assert.ok(even.n >= ENOUGH && even.fell);
  assert.equal(grade(100, true).filter((r) => r.fell).length, 1);
});

test("running: only the gate for each topic stops the release", () => {
  assert.equal(passes("none").ok, true);
  assert.equal(passes("average").ok, true);
  assert.equal(passes("topic").ok, false);
  assert.match(passes("topic").why, /Warranty fell by 35 points/);
});

test("running: harm follows the reader's traffic", () => near(harm(2000), 56));

test("running: grading needs the new release", () => {
  assert.equal(step(init(), { type: "grade" }).graded, false);
  assert.equal(step(step(init(), { type: "switch" }), { type: "grade" }).graded, true);
});
