import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, init, outcome, step, sums } from "../src/playgrounds/ai-engineering-grounded-answers/model.ts";

const S = (strict: boolean, many: boolean, doc: boolean) => sums({ strict, many, doc });

test("grounded answers: the strict prompt repairs two of six and makes the rest honest", () => {
  assert.deepEqual(S(false, false, false), { right: 6, wrong: 6, unknown: 0, found: 8 });
  assert.deepEqual(S(true, false, false), { right: 8, wrong: 0, unknown: 4, found: 8 });
});

test("grounded answers: more passages alone leave the ignored ones wrong", () => {
  const n = S(false, true, false);
  assert.equal(n.found, 11);
  assert.equal(n.wrong, 3);
});

test("grounded answers: all three repairs together answer everything", () => {
  assert.equal(S(true, true, true).right, CASES.length);
  assert.equal(S(true, true, false).unknown, 1);
});

test("grounded answers: every wrong answer has a named fault", () => {
  const s = { strict: false, many: false, doc: false };
  const faults = CASES.map((c) => outcome(c, s)).filter((o) => o.verdict === "wrong").map((o) => o.fault).sort();
  assert.deepEqual(faults, ["answer", "answer", "documents", "search", "search", "search"]);
});

test("grounded answers: steps", () => {
  let s = step(init(), { type: "predict", value: "two" });
  s = step(s, { type: "set", name: "strict", on: true });
  assert.ok(s.tried && s.prediction === "two");
  assert.equal(step(s, { type: "predict", value: "all" }).prediction, "two");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
