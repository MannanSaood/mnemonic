import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CHALLENGES, ORDER, init, results, staleDoc, step, verdict, type Action, type Change, type State } from "../src/playgrounds/rust-testing/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run = (change: Change): Action[] => [{ type: "change", change }, { type: "run" }];
const fails = (s: State) => results(s).filter((r) => r.status === "fails").map((r) => r.place);
const full: Action[] = [{ type: "outside", on: true }, { type: "doc", doc: "asserts" }];

test("rust-testing: a dropped export passes the unit test and reaches users", () => {
  const s = play(init(), ...run("export"));
  assert.deepEqual(fails(s), []);
  assert.equal(verdict(s), "escaped");
  assert.ok(s.done.includes("escape"));
  assert.equal(s.revealed, false, "nothing outside was there to answer the question");
});

test("rust-testing: tests/ and the docs notice the export, as the prediction says", () => {
  const s = play(init(), ...full, ...run("export"));
  assert.deepEqual(fails(s), ["outside", "doc"]);
  assert.equal(ANSWER, "outer");
  assert.ok(s.revealed);
});

test("rust-testing: only the test in the file sees the rounding rule", () => {
  const s = play(init(), ...full, ...run("round"));
  assert.deepEqual(fails(s), ["unit"]);
  assert.ok(s.done.includes("inside"));
});

test("rust-testing: renaming a private helper is a false alarm for the unit test alone", () => {
  let s = play(init(), ...full, ...run("rename"));
  assert.equal(verdict(s), "alarm");
  s = play(s, { type: "unit", on: false }, { type: "run" });
  assert.equal(verdict(s), "quiet");
});

test("rust-testing: an example goes stale in silence as text, and for results also when it only prints", () => {
  let s = play(init(), { type: "doc", doc: "text" }, ...run("args"));
  assert.ok(staleDoc(s) && s.done.includes("stale"));
  s = play(s, { type: "doc", doc: "prints" }, { type: "run" });
  assert.deepEqual(fails(s), ["doc"], "a changed signature stops it compiling");
  s = play(s, ...run("result"));
  assert.ok(staleDoc(s));
  assert.equal(verdict(play(s, { type: "doc", doc: "asserts" })), "caught");
});

test("rust-testing: the full setup lets nothing harmful through, and a new setup starts a new table", () => {
  let s = play(init(), ...full, ...ORDER.flatMap(run));
  assert.equal(s.history.length, 5);
  assert.ok(s.done.includes("all"));
  s = play(s, { type: "outside", on: false });
  assert.deepEqual(s.history, []);
  assert.equal(s.ran, false);
});

test("rust-testing: every challenge can be met, and reset clears", () => {
  const s = play(init(), ...run("export"), { type: "doc", doc: "text" }, { type: "run" }, ...full, ...ORDER.flatMap(run));
  assert.equal(s.done.length, CHALLENGES.length);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
