import { test } from "node:test";
import assert from "node:assert/strict";
import { CRASHES, damage, init, play, sawBothGaps, step, type Action, type Setup, type State } from "../src/playgrounds/reliability-distributed-cron-and-idempotency/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const setup = (s: Partial<Setup> = {}): Setup => ({ crash: "between", policy: "again", nameFrom: "due", job: "billing", ...s });
const runs = (s: Partial<Setup>) => CRASHES.map((crash) => play(setup({ ...s, crash })).runs);

test("cron: the log is the same whether the launch happened or not", () => {
  const before = play(setup({ crash: "before", policy: "skip" })), between = play(setup({ crash: "between", policy: "skip" }));
  assert.deepEqual(before.log, between.log);
  assert.equal(before.startedByA, false);
  assert.equal(between.startedByA, true);
  assert.notDeepEqual(play(setup({ crash: "after" })).log, between.log);
});

test("cron: skipping can miss a run, starting again can double it", () => {
  assert.deepEqual(runs({ policy: "skip" }), [0, 1, 1]);
  assert.deepEqual(runs({ policy: "again" }), [1, 2, 1]);
});

test("cron: a name made from the due time gives one run at every crash point", () => {
  assert.deepEqual(runs({ policy: "name" }), [1, 1, 1]);
  assert.ok(play(setup({ policy: "name" })).lines.some((l) => l.text.includes("already exists")));
  assert.deepEqual(runs({ policy: "name", nameFrom: "now" }), [1, 2, 1], "a name made from the clock differs after the failover");
});

test("cron: only the idempotent job is safe with any number of runs", () => {
  assert.ok([0, 1, 2].every((n) => damage("cleanup", n).ok));
  for (const job of ["billing", "mail"] as const) assert.deepEqual([0, 1, 2].map((n) => damage(job, n).ok), [false, true, false]);
});

test("cron: the guided path", () => {
  let s = run(init(), { type: "predict", value: "no" }, { type: "run" });
  assert.equal(s.shown!.runs, 2);
  assert.equal(run(s, { type: "predict", value: "unknown" }).prediction, "no", "no second guess");
  s = run(s, { type: "set", set: { crash: "before" } });
  assert.equal(s.shown, null, "a changed setup needs a new run");
  s = run(s, { type: "run" });
  assert.ok(sawBothGaps(s, "again"));
  s = run(s, { type: "run", set: { crash: "between", policy: "name" } });
  assert.deepEqual([s.shown!.runs, s.board["between/name"]], [1, 1]);
  const now = run(s, { type: "set", set: { nameFrom: "now" } });
  assert.equal(now.board["between/name"], undefined, "results of the other naming rule are cleared");
  assert.equal(now.board["between/again"], 2);
  assert.ok(run(s, { type: "set", set: { job: "mail" } }).shown, "another job keeps the result");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
