import { test } from "node:test";
import assert from "node:assert/strict";
import { EDITS, EXAMPLE, INVOICES, START, current, exampleRun, init, invoiceTax, report, step, type State, type Style } from "../src/playgrounds/code-craft-comments-and-self-documenting-code/model.ts";

const review = (s: State, style: Style, verdicts: ("merge" | "reject")[]) =>
  verdicts.reduce((x, verdict) => step(x, { type: "decide", verdict }), step(s, { type: "style", style }));

test("comments: rounding per line and rounding once differ on the example", () => {
  assert.equal(invoiceTax(START, EXAMPLE), 42);
  assert.equal(invoiceTax({ ...START, perLine: false }, EXAMPLE), 41);
});

test("comments: merging everything in file A leaves four false statements and no alarm", () => {
  const s = review(init(), "what", ["merge", "merge", "merge", "merge"]);
  const r = report("what", s.files.what);
  assert.deepEqual([r.falseClaims, r.redRuns, r.done], [4, 0, true]);
  assert.ok(r.wrongInvoices > 0 && r.wrongInvoices < INVOICES.length);
});

test("comments: file B raises an alarm for the new rate and for rounding once", () => {
  let s = review(init(), "why", ["merge"]);
  assert.equal(current(s.files.why)!.id, "rate");
  assert.deepEqual(exampleRun(s.files.why, EDITS[1]), { got: 44, want: 42, ok: false });
  s = review(s, "why", ["merge"]);
  assert.deepEqual(exampleRun(s.files.why, EDITS[2]), { got: 43, want: 44, ok: false });
  s = review(s, "why", ["reject"]);
  assert.equal(exampleRun(s.files.why, EDITS[3]).ok, true, "the example has no line under 1.00");
  s = review(s, "why", ["merge"]);
  assert.deepEqual(report("why", s.files.why), { falseClaims: 0, wrongInvoices: 0, refused: 0, done: true, redRuns: 2 });
});

test("comments: even perfect reviews leave the repeating comment false", () => {
  const s = review(init(), "what", ["merge", "merge", "reject", "merge"]);
  const r = report("what", s.files.what);
  assert.deepEqual([r.falseClaims, r.wrongInvoices], [3, 0]);
});

test("comments: refusing a wanted change shows up in the invoices", () => {
  const r = report("why", review(init(), "why", ["merge", "reject"]).files.why);
  assert.equal(r.refused, 1);
  assert.ok(r.wrongInvoices > 0);
});
