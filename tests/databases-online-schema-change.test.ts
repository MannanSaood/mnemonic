import { test } from "node:test";
import assert from "node:assert/strict";
import { END, FILL, MAX_REPORT, POOL, START, init, simulate, step, summary, why, type Action, type State } from "../src/playgrounds/databases-online-schema-change/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const RUN: Action = { type: "run" };

test("schema change: a quick ALTER behind a report stops every request", () => {
  const s = run(init(), { type: "guess", guess: "ms" }, RUN);
  assert.equal(s.revealed, true);
  assert.deepEqual([s.last!.done, s.last!.delayed, s.last!.errors, s.last!.worst], [30, 100, 180, 28]);
  assert.equal(Math.max(...s.last!.line), POOL);
  assert.match(why(s.last!), /waited 28 seconds for the report/);
  assert.match(summary(s)!, /without a lock timeout: 100 requests waited, up to 28 s, and 180 failed/);
});

test("schema change: without a report the same ALTER is harmless", () => {
  const s = run(init(), { type: "report", seconds: 0 }, RUN);
  assert.deepEqual([s.last!.delayed, s.last!.errors, s.last!.done], [0, 0, START]);
  assert.equal(s.revealed, false);
  assert.match(why(s.last!), /nobody noticed/);
});

test("schema change: a lock timeout limits the wait and retries until the report is done", () => {
  const o = simulate("add", true, 30);
  assert.deepEqual([o.gaveUp, o.worst, o.errors, o.done], [6, 1, 0, 32]);
  assert.equal(Math.max(...o.line), 10);
  assert.equal(simulate("add", true, 5).gaveUp, 1);
});

test("schema change: a timeout does not help a change that holds the lock", () => {
  const o = simulate("single", true, 30);
  assert.deepEqual([o.worst, o.errors], [FILL, 200]);
  assert.match(why(o), /no timeout ends that/);
  const quiet = simulate("single", false, 0);
  assert.equal(quiet.worst, FILL);
  assert.equal(simulate("single", false, 30).worst, 58); // waiting and holding add up
});

test("schema change: small steps need the timeout as well", () => {
  const good = simulate("split", true, 30), bad = simulate("split", false, 30);
  assert.deepEqual([good.worst, good.errors], [1, 0]);
  assert.deepEqual([bad.worst, bad.errors], [28, 180]);
  assert.equal(good.done, 32 + FILL);
  assert.deepEqual(good.spans.filter((x) => x.kind === "hold").map((x) => x.from), [32, 62]);
});

test("schema change: every run ends inside the picture and errors start at a full pool", () => {
  for (const plan of ["add", "single", "split"] as const) for (const timeout of [false, true]) for (let r = 0; r <= MAX_REPORT; r += 5) {
    const o = simulate(plan, timeout, r);
    assert.ok(o.done <= END);
    assert.ok(o.line.every((q) => q <= POOL));
    assert.equal(o.errors > 0, Math.max(...o.line) >= POOL && o.worst > POOL / 10);
  }
});

test("schema change: controls clear the picture, runs are kept, reset", () => {
  let s = run(init(), RUN, { type: "timeout", on: true });
  assert.equal(s.last, null);
  assert.equal(s.runs.length, 1);
  s = run(s, RUN);
  assert.match(summary(s)!, /with a lock timeout: 60 requests.*Your worst run.*without one: 100 requests/);
  assert.equal(step(s, { type: "guess", guess: "none" }).guess, null);
  assert.equal(step(s, { type: "report", seconds: 999 }).report, MAX_REPORT);
  assert.equal(step(s, { type: "report", seconds: NaN }).report, 0);
  for (let i = 0; i < 9; i++) s = step(s, RUN);
  assert.equal(s.runs.length, 5);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
