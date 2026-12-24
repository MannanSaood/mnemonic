import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, badLines, compare, init, lineText, run, signature, step, type Action, type State } from "../src/playgrounds/rust-error-handling/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const ALL_TRY: Action[] = [{ type: "toggleStep", step: "columns" }, { type: "toggleStep", step: "cents" }, { type: "toggleStep", step: "currency" }];

test("rust-error-handling: unwrap on one bad amount imports 2 of 6 and crashes, as the prediction says", () => {
  assert.equal(ANSWER, "stop");
  const s = play(init(), { type: "guess", guess: "stop" }, { type: "run" });
  assert.equal(lineText(2, s.file[2]), "po_3,12.50,EUR");
  assert.equal(s.outcome!.end, "panicked");
  assert.deepEqual([s.outcome!.imported, s.outcome!.at, s.outcome!.unread], [2, 3, 3]);
  assert.match(s.outcome!.message, /InvalidDigit/);
  assert.equal(play(s, { type: "guess", guess: "skip" }).guess, "stop", "locked after the run");
});

test("rust-error-handling: ? changes the signature and needs a From impl", () => {
  assert.equal(signature(init().design), "Payout");
  let s = play(init(), { type: "toggleStep", step: "cents" }, { type: "run" });
  assert.equal(signature(s.design), "Result<Payout, LineError>");
  assert.equal(s.outcome!.end, "compile-error");
  assert.match(s.outcome!.message, /E0277/);
  assert.equal(s.runs, 0, "a program that does not compile never ran");
  s = play(s, { type: "toggleFrom" }, { type: "run" });
  assert.equal(s.outcome!.end, "finished");
  assert.deepEqual([s.outcome!.imported, s.outcome!.rejected], [5, 1]);
});

test("rust-error-handling: ? in the caller stops at the bad line without a crash", () => {
  const s = play(init(), ...ALL_TRY, { type: "toggleFrom" }, { type: "caller", caller: "try" }, { type: "run" });
  assert.equal(s.outcome!.end, "returned-err");
  assert.deepEqual([s.outcome!.imported, s.outcome!.unread], [2, 3]);
  assert.ok(s.done.includes("err"));
});

test("rust-error-handling: one leftover unwrap still crashes on its own kind of bad line", () => {
  // columns and cents use ?, currency still unwraps; line 5 gets an unknown currency
  const breakIt: Action[] = [1, 2, 3].map(() => ({ type: "breakLine", line: 4 }));
  const s = play(init(), ALL_TRY[0], ALL_TRY[1], { type: "toggleFrom" }, ...breakIt, { type: "run" });
  assert.equal(s.file[4], "currency");
  assert.equal(s.outcome!.end, "panicked");
  assert.equal(s.outcome!.at, 5);
  assert.equal(s.outcome!.rejected, 1, "line 3 was set aside before the crash");
});

test("rust-error-handling: with match every good line lands, however many are bad", () => {
  const s = play(init(), ...ALL_TRY, { type: "toggleFrom" }, { type: "breakLine", line: 0 }, { type: "breakLine", line: 5 }, { type: "run" });
  assert.equal(badLines(s.file), 3);
  assert.deepEqual([s.outcome!.imported, s.outcome!.rejected, s.outcome!.unread], [3, 3, 0]);
  assert.ok(s.done.includes("keep"));
  const [crash, stop, keep] = compare(s.file).map((r) => r.outcome);
  assert.deepEqual([crash.imported, stop.imported, keep.imported], [0, 0, 3]);
});

test("rust-error-handling: a clean file hides the difference, and breaking a line cycles back to good", () => {
  const clean = play(init(), { type: "breakLine", line: 2 }, { type: "breakLine", line: 2 }, { type: "breakLine", line: 2 });
  assert.equal(badLines(clean.file), 0);
  assert.ok(compare(clean.file).every((r) => r.outcome.end === "finished" && r.outcome.imported === 6));
  assert.equal(run(clean.file, init().design).end, "finished");
  assert.deepEqual(play(clean, { type: "run" }, { type: "reset" }), init());
});
