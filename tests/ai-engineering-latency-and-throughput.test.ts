import { test } from "node:test";
import assert from "node:assert/strict";
import { START, init, step, times } from "../src/playgrounds/ai-engineering-latency-and-throughput/model.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test("latency: half the prompt saves 0.2 s, half the answer saves 5 s", () => {
  near(times(START).total, 10.4);
  near(times(step(init(), { type: "try", what: "prompt" })).total, 10.2);
  near(times(step(init(), { type: "try", what: "answer" })).total, 5.4);
});

test("latency: streaming moves the first word and not the last", () => {
  const on = times({ ...START, stream: true });
  near(on.seen, 0.4);
  near(on.total, times(START).total);
});

test("latency: sharing slows each user and raises the total output", () => {
  const one = times(START), many = times({ ...START, share: 32 });
  assert.ok(many.perUser < one.perUser && many.machine > one.machine * 15);
});

test("latency: a long prompt with a short answer turns it around", () => {
  const t = times({ ...START, prompt: 20000, answer: 10 });
  assert.ok(t.read > t.write);
});

test("latency: steps clamp the input", () => {
  assert.equal(step(init(), { type: "set", name: "share", value: 0 }).share, 1);
  assert.equal(step(init(), { type: "set", name: "answer", value: NaN }).answer, 10);
});
