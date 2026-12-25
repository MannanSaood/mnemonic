import { test } from "node:test";
import assert from "node:assert/strict";
import { JOBS, best, init, step, verdict } from "../src/playgrounds/ai-engineering-when-to-fine-tune/model.ts";

const job = (id: string) => JOBS.find((j) => j.id === id)!;

test("fine-tune: everything works tuned on the first day, facts break later", () => {
  assert.ok(JOBS.every((j) => verdict(j, "tuned", "start") === "works"));
  assert.deepEqual(JOBS.filter((j) => verdict(j, "tuned", "fact") === "wrong").map((j) => j.id), ["prices", "hours"]);
});

test("fine-tune: the least work that lasts", () => {
  assert.deepEqual(JOBS.map((j) => best(j, 2, 1)), ["lookup", "prompt", "prompt", "tuned", "prompt", "tuned"]);
});

test("fine-tune: many changes turn a prompt edit into a lookup", () => {
  assert.equal(best(job("hours"), 2, 1), "prompt");
  assert.equal(best(job("hours"), 20, 1), "lookup");
});

test("fine-tune: time passes only when all jobs have a means", () => {
  let s = step(init(), { type: "at", value: "fact" });
  assert.equal(s.at, "start");
  s = step(step(s, { type: "all", means: "tuned" }), { type: "at", value: "fact" });
  assert.equal(s.at, "fact");
});

test("fine-tune: numbers are clamped", () => {
  assert.equal(step(init(), { type: "perMonth", value: -4 }).perMonth, 0);
  assert.equal(step(init(), { type: "models", value: 99 }).models, 6);
});
