import { test } from "node:test";
import assert from "node:assert/strict";
import { counts, decide, init, mergeProgram, programLines, rows, runProgram, step, PROGRAM, type Action, type State } from "../src/playgrounds/git-three-way-merge/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("merge: the four cases", () => {
  assert.deepEqual(decide(5, 5, 8), { verdict: "theirs", value: 8 });
  assert.deepEqual(decide(5, 8, 5), { verdict: "ours", value: 8 });
  assert.deepEqual(decide(5, 8, 8), { verdict: "same", value: 8 });
  assert.equal(decide(5, 8, 9).verdict, "conflict");
  assert.equal(decide<number>(undefined, 5, 8).verdict, "unknown");
});

test("merge: a one-sided change wins and reveals the answer; both sides ask", () => {
  let s = run(init(), { type: "change", side: "theirs", at: 0 }, { type: "merge" });
  assert.equal(rows(s)[0].value, "8s");
  assert.ok(s.seenOneSided);
  assert.equal(counts(s).asked, 0);
  s = run(s, { type: "change", side: "ours", at: 1 }, { type: "change", side: "theirs", at: 1 }, { type: "change", side: "theirs", at: 1 });
  assert.equal(rows(s)[1].verdict, "conflict");
  s = run(s, { type: "change", side: "ours", at: 1 });
  assert.equal(rows(s)[1].verdict, "same");
  assert.equal(counts(run(s, { type: "base" })).asked, 1, "the timeout becomes a question without the base");
});

test("merge: two working branches give a clean merge that fails", () => {
  assert.ok(runProgram(PROGRAM.ours).ok);
  assert.ok(runProgram(PROGRAM.theirs).ok);
  assert.ok(mergeProgram().every((m) => m.verdict !== "conflict"));
  const s = run(init(), { type: "mergeProgram" }, { type: "run" });
  assert.deepEqual(runProgram(programLines(s)), { ok: false, line: 2, error: "NameError: name 'fee' is not defined" });
  assert.ok(runProgram(programLines(step(s, { type: "fix" }))).ok);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
