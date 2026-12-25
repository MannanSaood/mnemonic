import { test } from "node:test";
import assert from "node:assert/strict";
import { CLEAR, ORDER, REQUESTS, VAGUE, init, lookup, pick, rightPicks, step } from "../src/playgrounds/ai-engineering-tool-calling/model.ts";

test("tool calling: a sentence does not stop the call, the session does", () => {
  assert.ok(lookup(false).result.includes(ORDER.address));
  assert.ok(!lookup(true).leaked && !lookup(true).result.includes(ORDER.address));
});

test("tool calling: vague tools are guesses, clear ones are picked for a reason", () => {
  assert.equal(rightPicks(VAGUE), 2);
  assert.ok(REQUESTS.every((r) => pick(r.text, VAGUE).guess));
  assert.equal(rightPicks(CLEAR), 7);
});

test("tool calling: one added word repairs the last request", () => {
  let s = step(init(), { type: "preset", clear: true });
  s = step(s, { type: "edit", id: "return", text: s.tools[2].text + " Also when it arrived damaged." });
  assert.equal(rightPicks(s.tools), 8);
  assert.equal(s.edits, 1);
});

test("tool calling: steps", () => {
  let s = step(step(init(), { type: "predict", value: "none" }), { type: "ask" });
  assert.equal(step(s, { type: "predict", value: "text" }).prediction, "none");
  s = step(s, { type: "session", on: true });
  assert.ok(s.session);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
