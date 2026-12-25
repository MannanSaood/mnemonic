import { test } from "node:test";
import assert from "node:assert/strict";
import { COPIES, REQUESTS, asText, drift, init, render, stale, step, summary, type State } from "../src/playgrounds/code-craft-plain-text-and-code-generation/model.ts";

const all = (s: State, how: (s: State) => State) => { for (let i = 0; i < REQUESTS.length; i++) s = step(how(step(s, { type: "request" })), { type: "ship" }); return s; };

test("a change to the list makes all three copies stale", () => {
  const s = step(init(), { type: "request" });
  assert.deepEqual(stale(s), [...COPIES]);
  assert.deepEqual(drift(s.list, s.copies.go), { missing: ["currency"], extra: [] });
  assert.deepEqual(asText(s.list).at(-1), "currency text");
});
test("scenario 1: by hand four changes are 16 edits", () => {
  const s = all(init(), (x) => COPIES.reduce((y, copy) => step(y, { type: "copy", copy }), x));
  assert.equal(s.edits, 16);
  assert.match(summary(s), /4 changes with 16 edits.*Everything matched.*needs 4 edits/);
});
test("scenario 2: with the generator four changes are 4 edits", () => {
  const s = all(init(), (x) => step(x, { type: "generate" }));
  assert.deepEqual([s.edits, s.runs], [4, 4]);
  assert.match(summary(s), /wrote each change once/);
});
test("scenario 3: a forgotten copy goes out, and a rename leaves an old field", () => {
  let s = step(init(), { type: "request" });
  s = step(step(s, { type: "copy", copy: "go" }), { type: "ship" });
  assert.match(summary(s), /In 1 of 1 release a program had other fields than the list, 2 programs/);
  s = step(s, { type: "request" });
  assert.deepEqual(drift(s.list, s.copies.go), { missing: ["amount_cents"], extra: ["amount"] });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
test("the generated text", () => {
  assert.deepEqual(render("go", init().list), ["type Order struct {", "  OrderID string", "  Amount int64", "  At time.Time", "}"]);
  assert.equal(render("sql", init().list)[2], "  amount bigint,");
});
