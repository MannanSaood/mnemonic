import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGES, SCRIPT, explain, init, machine, recover, runNext, setup, step, summary, sweep, total, writePage, type Action, type State } from "../src/playgrounds/databases-wal-and-crash-recovery/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const next: Action = { type: "next" }, crash: Action = { type: "crash" }, rec: Action = { type: "recover" };
const values = (c: ReturnType<typeof machine>["disk"]) => PAGES.map((p) => c[p].value);

test("wal: the guided crash keeps T1, which was only in the log, and removes T2, which was on disk", () => {
  const s = run(init(), { type: "guess", guess: "disk" }, { type: "setup" }, crash, rec, rec);
  const r = recover(s.m);
  assert.deepEqual(values(r.found), [500, 200, 250]);
  assert.deepEqual(values(r.afterRedo), [400, 300, 250]);
  assert.deepEqual(values(r.final), [400, 300, 300]);
  assert.deepEqual([r.redone, r.undone, r.winners, r.losers], [[1, 3], [2], ["T1"], ["T2"]]);
  assert.equal(s.revealed, true);
  assert.match(summary(s)!, /crashed the database 1 time\. Recovery redid 2 changes and undid 1\./);
});

test("wal: a commit flushes the log and no page", () => {
  let m = machine();
  for (let i = 0; i < 4; i++) m = runNext(m);
  assert.equal(m.flushed, 4);
  assert.deepEqual(values(m.disk), [500, 200, 300]);
  assert.equal(recover(m).right, true);
});

test("wal: writing a page flushes the log up to that page's last change", () => {
  let m = runNext(runNext(machine()));
  assert.equal(m.flushed, 0);
  m = writePage(m, "cara", true);
  assert.equal(m.flushed, 2);
  assert.deepEqual(recover(m).undone, [2, 1]);
  assert.equal(recover(m).right, true);
});

test("wal: a page written before its log record cannot be undone", () => {
  const s = run(init(), { type: "rule", on: false }, next, next, { type: "write", page: "cara" }, crash, rec, rec);
  const r = recover(s.m);
  assert.equal(r.right, false);
  assert.equal(total(r.final), 950);
  assert.equal(s.broke, 1);
  assert.match(explain(s), /without a log record/);
});

test("wal: every possible crash recovers with the rule, and 15 of 39 do not without it", () => {
  assert.deepEqual(sweep(true), { crashes: 39, right: 39 });
  assert.deepEqual(sweep(false), { crashes: 39, right: 24 });
});

test("wal: recovering twice gives the same result, because pages remember their last change", () => {
  const m = setup();
  const r = recover(m);
  const twice = recover({ ...m, disk: r.afterRedo });
  assert.deepEqual(twice.redone, []);
  assert.deepEqual(values(twice.final), values(r.final));
});

test("wal: nothing runs after the crash, the script ends, the guess locks, reset", () => {
  let s = run(init(), ...Array(9).fill(next));
  assert.equal(s.m.done, SCRIPT.length);
  s = run(s, crash, next, { type: "write", page: "ana" });
  assert.equal(s.phase, "crashed");
  assert.deepEqual(values(s.m.disk), [500, 200, 300]);
  s = run(s, rec, rec);
  assert.deepEqual(values(recover(s.m).final), [400, 350, 250]);
  assert.equal(summary(s), null); // nothing was undone yet
  s = run(s, { type: "setup" }, crash, rec, rec, { type: "guess", guess: "t1" }, { type: "sweep" });
  assert.equal(s.guess, null);
  assert.match(summary(s)!, /all 39 possible crashes, log first is right 39 times and page first 24 times/);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
