import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, INCIDENTS, TARGET, VIEWS, after, good, init, report, revealed, running, solved, step, summary, total, type Action, type State, type View } from "../src/playgrounds/go-internals-profiling/model.ts";

const T = "go-internals-profiling: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const open = (view: View): Action => ({ type: "open", view });
const by = (id: string) => INCIDENTS.find((i) => i.id === id)!;

test(T + "the CPU profile holds 14 of the 420 ms of a slow quote", () => {
  const r = report(by("lock"), "cpu");
  assert.equal(r.total, 420);
  assert.equal(r.covered, 14);
  assert.match(r.rows[0].label, /json/);
  assert.equal(ANSWER, "few");
});

test(T + "block names the waiter, mutex names the holder", () => {
  assert.match(report(by("lock"), "block").rows[0].label, /Rates\.Get, Lock/);
  assert.match(report(by("lock"), "mutex").rows[0].label, /Rates\.refresh, Unlock/);
  assert.equal(report(by("lock"), "block").covered, 380);
});

test(T + "network waits are in the trace and in no profile", () => {
  for (const v of VIEWS.filter((x) => x !== "trace")) assert.ok(report(by("net"), v).covered <= running(by("net").segs), v);
  assert.equal(report(by("net"), "block").rows.length, 0);
  assert.match(report(by("net"), "trace").rows[0].label, /network in db\.LoadItems/);
});

test(T + "channel waits are in block and not in mutex", () => {
  assert.equal(report(by("chan"), "block").covered, 480);
  assert.equal(report(by("chan"), "mutex").rows.length, 0);
});

test(T + "with a busy CPU the CPU profile names the function and the trace does not", () => {
  assert.equal(report(by("cpu"), "cpu").rows[0].label, "regexp.Compile");
  assert.equal(report(by("cpu"), "trace").rows[0].label, "running");
});

test(T + "the trace covers the whole request; shares add up", () => {
  for (const inc of INCIDENTS) {
    assert.equal(report(inc, "trace").covered, total(inc.segs));
    for (const v of VIEWS) {
      const r = report(inc, v);
      if (r.rows.length) assert.ok(Math.abs(r.rows.reduce((n, x) => n + x.share, 0) - 1) < 1e-9);
    }
  }
});

test(T + "each incident has one fix that works, and no fix makes it slower", () => {
  for (const inc of INCIDENTS) {
    assert.ok(total(inc.segs) > TARGET);
    assert.equal(inc.fixes.filter(good).length, 1, inc.id);
    for (const f of inc.fixes) { assert.equal(f.to.length, inc.segs.length); assert.ok(after(f) <= total(inc.segs)); }
  }
});

test(T + "guided path: faster JSON saves 9 ms, the lock fix brings 420 to 41", () => {
  let s = run(init(), { type: "guess", guess: "all" }, { type: "fix", fix: 0 });
  assert.equal(s.work[0].fix, null, "no fix before looking");
  s = run(s, open("cpu"));
  assert.ok(revealed(s));
  s = run(s, { type: "fix", fix: 0 });
  assert.equal(after(INCIDENTS[0].fixes[0]), 411);
  assert.equal(solved(s, 0), false);
  s = run(s, open("block"), open("mutex"), { type: "fix", fix: 1 });
  assert.equal(after(INCIDENTS[0].fixes[1]), 41);
  assert.ok(solved(s, 0));
  s = run(s, { type: "incident", at: 2 }, open("trace"), { type: "fix", fix: 2 });
  assert.deepEqual(summary(s), { solved: 2, before: 790, onCpu: 32, after: 73, views: 4, wrong: 1 });
  assert.deepEqual(run(s, { type: "reset" }), init());
});
