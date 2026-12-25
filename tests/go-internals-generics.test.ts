import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, assertions, compiled, dictionaries, fit, init, perType, step, written, wrongResult, type Action, type TypeId } from "../src/playgrounds/go-internals-generics/model.ts";

const run = (acts: Action[], from = init()) => acts.reduce(step, from);
const use = (...ids: TypeId[]): Action[] => ids.map((id) => ({ type: "use", id }));
const param: Action = { type: "way", way: "param" };

test("three pointers and Cents make two functions and four dictionaries", () => {
  const s = run([param, ...use("template", "plan", "cents")]);
  assert.deepEqual(compiled(s).map((f) => f.name), ["Get[go.shape.*uint8]", "Get[go.shape.int64]"]);
  assert.deepEqual(compiled(s)[0].for, ["session", "template", "plan"]);
  assert.deepEqual([dictionaries(s), perType(s), written(s), assertions(s)], [4, 4, 1, 0]);
  assert.ok(s.found.share);
});

test("structs with the same fields share, and every type runs exactly one function", () => {
  const s = run([param, ...use(...IDS.filter((i) => i !== "session"))]);
  assert.equal(compiled(s).length, 4);
  assert.deepEqual(compiled(s).flatMap((f) => f.for).sort(), [...IDS].sort());
  assert.ok(s.found.pair);
});

test("copies grow with the types, the interface moves the cost to the callers", () => {
  const s = run(use("template", "rate"));
  assert.deepEqual([written(s), compiled(s).length, assertions(s), fit(s)], [3, 3, 0, "costly"]);
  const i = run([{ type: "way", way: "iface" }], s);
  assert.deepEqual([written(i), compiled(i).length, assertions(i), fit(i)], [1, 1, 3, "costly"]);
  assert.equal(fit(run([param], s)), "good");
});

test("the wrong type is a compile error, except behind an interface", () => {
  assert.equal(wrongResult(run([param, { type: "wrong" }])), "compile");
  const s = run([{ type: "way", way: "iface" }, { type: "wrong" }]);
  assert.equal(wrongResult(s), "panic");
  assert.ok(s.found.panic);
  assert.equal(wrongResult(run([param], s)), null);
});

test("when the code only calls a method, the interface is enough", () => {
  const s = run([{ type: "job", job: "call" }, { type: "way", way: "iface" }, ...use("template", "cents")]);
  assert.deepEqual([written(s), compiled(s).length, assertions(s), fit(s)], [1, 1, 0, "good"]);
  assert.ok(s.found.enough);
  assert.equal(fit(run([param], s)), "costly");
});

test("the last type cannot be removed", () => {
  assert.deepEqual(run(use("session")).types, ["session"]);
  assert.deepEqual(run(use("rate", "session")).types, ["rate"]);
});
