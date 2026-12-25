import { test } from "node:test";
import assert from "node:assert/strict";
import { init, outcome, result, step, type Action, type State } from "../src/playgrounds/api-design-method-semantics/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("methods: links with GET act before a person does", () => {
  const s = run(init(), { type: "run" });
  assert.equal(outcome(s, "approve").verdict, "early");
  assert.equal(outcome(s, "draft").verdict, "early");
  assert.equal(result(s).early, 2);
  assert.equal(outcome(s, "show").verdict, "stuck");
});
test("methods: truthful methods survive the scanner and the lost reply", () => {
  const s = run(init(), { type: "method", id: "show", value: "GET" }, { type: "method", id: "approve", value: "POST" }, { type: "method", id: "address", value: "PUT" }, { type: "method", id: "draft", value: "DELETE" }, { type: "run" });
  const r = result(s);
  assert.ok(r.clean);
  assert.equal(r.ask, 3, "approve, order and points ask a person");
  assert.equal(outcome(s, "address").runs, 2);
});
test("methods: PUT on a call that adds is a false promise", () => {
  const o = outcome(run(init(), { type: "method", id: "points", value: "PUT" }), "points");
  assert.deepEqual([o.verdict, o.runs], ["double", 2]);
});
test("methods: a quiet network hides every mistake, and only offered methods are accepted", () => {
  const s = run(init(), { type: "toggle", what: "scanner" }, { type: "toggle", what: "lost" });
  assert.ok(result(s).clean);
  assert.equal(run(init(), { type: "method", id: "show", value: "DELETE" }).methods.show, "POST");
});
