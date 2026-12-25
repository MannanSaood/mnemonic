import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, LIMIT, NIGHT, asked, init, night, step } from "../src/playgrounds/ai-engineering-agent-loop-and-stopping/model.ts";

const g = (limit: boolean, key: boolean, help: boolean) => night({ limit, key, help });

test("agent loop: a limit alone still pays once for each step", () => {
  assert.equal(g(false, false, false).refunds, NIGHT);
  assert.deepEqual([g(true, false, false).refunds, g(true, false, false).end], [LIMIT, "limit"]);
});

test("agent loop: the key pays once, however often the agent tries", () => {
  assert.deepEqual([g(true, true, false).refunds, g(true, true, false).steps], [1, LIMIT]);
  assert.deepEqual([g(false, true, false).refunds, g(false, true, false).steps], [1, NIGHT]);
});

test("agent loop: a helpful error ends the run in three steps", () => {
  const n = g(true, false, true);
  assert.deepEqual([n.steps, n.refunds, n.end], [3, 1, "done"]);
});

test("agent loop: approving everything catches less than approving what matters", () => {
  const all = asked(KINDS.map((k) => k.id), 10), few = asked(["send", "large", "delete"], 10);
  assert.equal(all.questions, 60);
  assert.equal(few.questions, 7);
  assert.ok(few.caught === 3 && all.caught < 1);
  assert.equal(asked([], 10).missed, 3);
});

test("agent loop: steps", () => {
  let s = step(init(), { type: "run" });
  assert.ok(s.limit && s.ran);
  s = step(step(s, { type: "kind", id: "send" }), { type: "kind", id: "send" });
  assert.deepEqual(s.kinds, []);
  assert.equal(step(s, { type: "careful", value: -4 }).careful, 1);
});
