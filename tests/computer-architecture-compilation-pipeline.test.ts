import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS, STAGES, init, outcome, row, step, tally, type Action, type Fault, type Link, type State } from "../src/playgrounds/computer-architecture-compilation-pipeline/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go = (s: State, f: Fault, l: Link) => run(s, { type: "fault", value: f }, { type: "link", value: l }, { type: "all" });

test("pipeline: scenario 1, the compiler accepts a renamed function and the linker stops", () => {
  let s = step(init(), { type: "predict", value: "compile" });
  for (const st of ["preprocess", "compile", "assemble"]) {
    s = step(s, { type: "next" });
    assert.equal(s.rows.at(-1)!.stage, st); assert.ok(s.rows.at(-1)!.ok);
  }
  assert.equal(s.rows.at(-1)!.call, "e8 00 00 00 00");
  assert.equal(s.revealed, false);
  s = step(s, { type: "next" });
  assert.equal(s.rows.at(-1)!.ok, false);
  assert.match(s.rows.at(-1)!.note, /undefined reference/);
  assert.ok(s.revealed && s.done.between);
  assert.equal(step(s, { type: "next" }), s);
  assert.equal(step(s, { type: "predict", value: "link" }).prediction, "compile");
});

test("pipeline: scenario 2, a typo stops at the compiler whichever way it is linked", () => {
  assert.equal(outcome("typo", "static").stop, "compile");
  assert.equal(outcome("typo", "shared").stop, "compile");
  assert.ok(go(init(), "typo", "static").done.early);
});

test("pipeline: scenario 3, a missing file stops the shared program only", () => {
  const s = go(go(init(), "nolib", "shared"), "nolib", "static");
  assert.deepEqual(s.results.map((r) => r.stop), ["load", null]);
  assert.equal(s.results[1].refund, 4820);
  assert.ok(s.done.late);
});

test("pipeline: scenario 4, a changed unit passes every stage", () => {
  const s = go(init(), "units", "shared");
  assert.equal(s.rows.length, STAGES.length);
  assert.equal(s.results[0].refund, -13000);
  assert.ok(s.done.silent);
  assert.deepEqual(tally(s), { compile: 0, link: 0, load: 0, wrong: 1, right: 0 });
});

test("pipeline: the filled hole is the distance from the end of the call", () => {
  assert.equal(0x201130 + 5 + 0x0b, 0x201140);
  assert.equal(row("link", "none", "static").call, "e8 0b 00 00 00");
});

test("pipeline: every stage before the stop is fine, and results do not repeat", () => {
  let s = init();
  for (const f of FAULTS) for (const l of ["static", "shared"] as Link[]) {
    s = go(s, f.id, l);
    assert.ok(s.rows.slice(0, -1).every((r) => r.ok));
    assert.equal(s.rows.at(-1)!.ok, outcome(f.id, l).stop === null);
  }
  s = go(s, "none", "static");
  assert.equal(s.results.length, 12);
  assert.ok(Object.values(s.done).every(Boolean));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
