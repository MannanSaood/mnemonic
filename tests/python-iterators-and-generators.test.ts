import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, FILE, TRUE_TOTAL, attempt, done, init, project, revealed, step, summary, trace, type Action, type Modes, type State,
} from "../src/playgrounds/python-iterators-and-generators/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const modes = (m: Partial<Modes> = {}): Modes => ({ read: "gen", parse: "gen", keep: "gen", ...m });

test("python-iterators-and-generators: generators move one row through every stage before reading the next", () => {
  const ops = trace(modes());
  assert.deepEqual(ops.slice(0, 7).map((o) => `${o.lane}${o.row}`), ["read1", "parse1", "keep1", "read2", "parse2", "keep2", "write2"]);
  assert.deepEqual(summary(modes()), { peak: 1, readsBeforeFirstWrite: 2 });
  assert.equal(ops.length, 40);
  assert.deepEqual(ops[6].states, { read: "suspended", parse: "suspended", keep: "suspended" });
  assert.deepEqual(ops[39].states, { read: "closed", parse: "closed", keep: "closed" });
});

test("python-iterators-and-generators: a list stage reads the whole file before the first write", () => {
  assert.deepEqual(summary(modes({ parse: "list" })), { peak: FILE.length, readsBeforeFirstWrite: FILE.length });
  assert.equal(project(modes({ parse: "list" }), 5_000_000), 5_000_000);
  assert.equal(project(modes(), 5_000_000), 1);
  const keep = summary(modes({ keep: "list" }));
  assert.ok(keep.peak >= 4 && keep.peak <= 5);
});

test("python-iterators-and-generators: scenario, the second loop over the same generator silently gives 0", () => {
  let s = run(init(), { type: "guess", guess: "right" }, { type: "next" });
  assert.equal(s.cursor, 7);
  assert.equal(run(s, { type: "second", how: "same" }).attempts.length, 0, "locked until the loop ends");
  s = run(s, { type: "end" }, { type: "second", how: "same" });
  assert.ok(done(s) && revealed(s));
  assert.equal(s.attempts[0].cents, 0);
  assert.ok(CHALLENGES[0].met(s.attempts));
});

test("python-iterators-and-generators: only a list at the last stage makes the second loop work", () => {
  assert.equal(attempt(modes({ read: "list", parse: "list" }), "same").cents, 0);
  const a = attempt(modes({ keep: "list" }), "same");
  assert.equal(a.cents, TRUE_TOTAL);
  assert.ok(CHALLENGES[1].met([a]) && !CHALLENGES[2].met([a]));
});

test("python-iterators-and-generators: a fresh pipeline reads the file twice, a tally reads it once", () => {
  assert.deepEqual([attempt(modes(), "fresh").fileReads, attempt(modes(), "tally").fileReads], [2, 1]);
  assert.ok(CHALLENGES[2].met([attempt(modes(), "tally")]));
  assert.ok(!CHALLENGES[2].met([attempt(modes(), "fresh")]));
});

test("python-iterators-and-generators: changing a stage restarts the loop, and reset clears everything", () => {
  const s = run(init(), { type: "end" }, { type: "mode", stage: "read", mode: "list" });
  assert.equal(s.cursor, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
