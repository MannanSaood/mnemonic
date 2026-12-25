import { test } from "node:test";
import assert from "node:assert/strict";
import { START, init, result, step } from "../src/playgrounds/ai-engineering-workflow-or-agent/model.ts";

test("workflow or agent: 20 steps at 95% give about 36 good tickets", () => {
  assert.equal(result(START, "agent").good, 36);
  assert.equal(result(START, "agent").calls, 20);
});

test("workflow or agent: checks help more than a slightly better model", () => {
  const checked = result({ ...START, found: 80 }, "agent").good, better = result({ ...START, right: 97 }, "agent").good;
  assert.equal(checked, 79);
  assert.equal(better, 54);
});

test("workflow or agent: the flow is better and cheaper, the mix better still", () => {
  const a = result(START, "agent"), f = result(START, "flow"), m = result(START, "mix");
  assert.ok(f.good > 70 && f.cost < a.cost / 5);
  assert.ok(m.good > f.good && m.cost < a.cost);
});

test("workflow or agent: when few tickets fit, the agent wins over the flow", () => {
  const s = { ...START, fits: 20, found: 80 };
  assert.ok(result(s, "agent").good > result(s, "flow").good * 3);
});

test("workflow or agent: steps clamp the input", () => {
  let s = step(init(), { type: "run" });
  s = step(s, { type: "set", name: "right", value: 150 });
  assert.equal(s.right, 100);
  assert.equal(result(s, "agent").good, 100);
  assert.equal(step(s, { type: "set", name: "cents", value: NaN }).cents, 0);
});
