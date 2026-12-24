import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, afterCrash, init, result, step, summary, wrongAt, type Action, type Point, type State } from "../src/playgrounds/databases-transactions-and-acid/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const ALL: Point[] = [1, 2, 3, 4, 5];

test("transactions-and-acid: a crash after the debit loses $100 only without a transaction", () => {
  const s = run(init(), { type: "guess", guess: "both" }, { type: "crash", at: 2 });
  assert.equal(s.revealed, true);
  assert.deepEqual(afterCrash("each", 2, DEFAULTS), { ana: 400, ben: 200, records: 1 });
  assert.deepEqual(afterCrash("tx", 2, DEFAULTS), { ana: 500, ben: 200, records: 0 });
  assert.equal(result("each", 2, DEFAULTS, null).label, "$100 missing");
  assert.equal(result("tx", 2, DEFAULTS, null).outcome, "untouched");
});

test("transactions-and-acid: over all five points, three commits are wrong at two and a transaction at none", () => {
  const s = run(init(), ...ALL.map((at): Action => ({ type: "crash", at })));
  assert.deepEqual(s.tried, ALL);
  assert.deepEqual(wrongAt("each", ALL), [1, 2]);
  assert.deepEqual(wrongAt("tx", ALL), []);
  assert.match(summary(s)!, /5 of 5 points.*wrong books at 2 of them.*at 0\./);
});

test("transactions-and-acid: a lost answer makes a new-id retry pay twice, and the same id safe", () => {
  assert.equal(result("tx", 4, DEFAULTS, "new").outcome, "twice");
  assert.equal(result("tx", 4, DEFAULTS, "same").outcome, "once");
  for (const at of [1, 2, 3] as Point[]) assert.equal(result("tx", at, DEFAULTS, "same").outcome, "once");
  const s = run(init(), { type: "crash", at: 2 }, { type: "crash", at: 4 }, { type: "retry", retry: "new" });
  assert.match(summary(s)!, /moved the money twice/);
});

test("transactions-and-acid: with three commits even a safe retry cannot repair the crash", () => {
  assert.equal(result("each", 2, DEFAULTS, "same").outcome, "missing");
  assert.equal(result("each", 1, DEFAULTS, "same").outcome, "recordOnly");
  assert.equal(result("each", 1, DEFAULTS, "new").label, "Extra record");
  assert.equal(result("each", 2, DEFAULTS, "new").outcome, "missing");
});

test("transactions-and-acid: not waiting for the disk can lose a reported transfer, but whole", () => {
  const r = result("tx", 5, { flush: false, bug: false }, null);
  assert.equal(r.outcome, "forgotten");
  assert.equal(r.books.ana + r.books.ben, 700);
  const s = run(init(), { type: "flush", on: false }, { type: "crash", at: 5 });
  assert.equal(s.forgot, true);
  assert.deepEqual(s.tried, []); // only default runs fill the map
});

test("transactions-and-acid: a transaction saves a wrong amount as faithfully as a right one", () => {
  const r = result("tx", 5, { flush: true, bug: true }, null);
  assert.equal(r.label, "$10 missing");
  assert.match(r.why, /do not mean correct/);
  assert.equal(result("tx", 2, { flush: true, bug: true }, null).outcome, "untouched");
  assert.equal(result("each", 2, { flush: true, bug: true }, null).label, "$100 missing");
});

test("transactions-and-acid: no retry after an answer, the guess locks, reset", () => {
  let s = run(init(), { type: "crash", at: 5 }, { type: "retry", retry: "new" });
  assert.equal(s.retry, null);
  s = run(s, { type: "crash", at: 2 }, { type: "guess", guess: "none" });
  assert.equal(s.guess, null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
