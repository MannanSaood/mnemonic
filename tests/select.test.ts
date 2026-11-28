import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANSWER, BATCH, SEED, avg, flushRun, init, lockOrder, max, runBatch, selectOnce, step,
  type Action, type CState, type Cid, type State,
} from "../src/playgrounds/select/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const chans = (o: Partial<Record<Cid, CState>>): Record<Cid, CState> => ({ done: "idle", jobs: "idle", retries: "idle", tick: "idle", ...o });
const ORDER: Cid[] = ["done", "jobs", "retries", "tick"];

test("select: the predicted shutdown race is a coin flip, whatever the source order", () => {
  const s = run(init(), { type: "guess", guess: "half" }, { type: "batch" });
  assert.equal(ANSWER, "half");
  const b = s.batch!;
  assert.equal(b.selects, BATCH);
  assert.ok(b.wins.done > 430 && b.wins.done < 570, `done won ${b.wins.done}`);
  assert.equal(b.wins.done + b.wins.jobs, BATCH);
  // about one push after cancel on average (geometric, p = 1/2), and some shutdowns handle several
  assert.ok(avg(b.afterCancel) > 0.8 && avg(b.afterCancel) < 1.25);
  assert.ok(max(b.afterCancel) >= 3);
  assert.ok(s.done.includes("noPriority"));
  // the guess is locked once the experiment has run
  assert.equal(run(s, { type: "guess", guess: "all" }).guess, "half");

  const last = run(init(), { type: "setOrder", doneLast: true }, { type: "batch" }).batch!;
  assert.ok(last.wins.done > 430 && last.wins.done < 570, `done written last won ${last.wins.done}`);
});

test("select: three ready cases share the wins evenly; nil and idle cases never win", () => {
  let seed = SEED;
  const wins: Record<string, number> = {};
  const c = chans({ jobs: "ready", retries: "ready", tick: "ready", done: "nil" });
  for (let i = 0; i < 3000; i++) {
    const r = selectOnce(c, ORDER, false, seed);
    seed = r.seed;
    assert.ok(!r.pollorder.includes("done"), "nil cases are left out of the poll order");
    wins[r.winner as string] = (wins[r.winner as string] ?? 0) + 1;
  }
  for (const k of ["jobs", "retries", "tick"]) assert.ok(wins[k] > 880 && wins[k] < 1120, `${k}: ${wins[k]}`);
  assert.equal(wins.done, undefined);
});

test("select: lock order is by channel address and never changes; poll order does", () => {
  const c = chans({ jobs: "ready", retries: "ready", tick: "ready", done: "closed" });
  const a = selectOnce(c, ORDER, false, 1);
  const b = selectOnce(c, ORDER, false, 99);
  assert.deepEqual(a.lockorder, ["tick", "done", "jobs", "retries"]);
  assert.deepEqual(a.lockorder, b.lockorder);
  assert.deepEqual(lockOrder(["retries", "jobs"]), ["jobs", "retries"]);
  const orders = new Set<string>();
  let seed = 7;
  for (let i = 0; i < 200; i++) { const r = selectOnce(c, ORDER, false, seed); seed = r.seed; orders.add(r.pollorder.join()); }
  assert.equal(orders.size, 24, "all 4! poll orders appear");
});

test("select: a closed jobs channel makes the naive loop spin on zero values", () => {
  const s = run(init(), { type: "set", c: "done", v: "idle" }, { type: "set", c: "jobs", v: "closed" }, { type: "batch" });
  const b = s.batch!;
  assert.equal(b.zeros, BATCH);
  assert.equal(b.pushes, 0);
  assert.equal(b.parkedAt, null);
  assert.ok(s.done.includes("spin"));
});

test("select: the fixed loop sets the closed channel to nil once, then parks", () => {
  const s = run(init(), { type: "setCode", code: "fixed" }, { type: "set", c: "done", v: "idle" }, { type: "set", c: "jobs", v: "closed" }, { type: "batch" });
  const b = s.batch!;
  assert.equal(b.nilled, 1);
  assert.equal(b.zeros, 0);
  assert.equal(b.parkedAt, 2);
  assert.equal(b.forever, false);
  assert.ok(s.done.includes("nilFix"));

  // run once: the first select nils jobs, the second parks with sudogs on the remaining three
  let t = run(init(), { type: "setCode", code: "fixed" }, { type: "set", c: "done", v: "idle" }, { type: "set", c: "jobs", v: "closed" }, { type: "once" });
  assert.deepEqual(t.nilled, ["jobs"]);
  assert.equal(t.trace!.effect, "nilled");
  t = run(t, { type: "once" });
  assert.equal(t.status, "parked");
  assert.deepEqual(t.parkedOn, ["tick", "done", "retries"]);
});

test("select: the fixed loop's ctx.Err() check handles no pushes after cancel", () => {
  const b = run(init(), { type: "setCode", code: "fixed" }, { type: "batch" }).batch!;
  assert.equal(b.selects, 0);
  assert.equal(b.checks, BATCH);
  assert.equal(max(b.afterCancel), 0);
});

test("select: default turns an idle select into a busy loop", () => {
  const s = run(init(), { type: "set", c: "done", v: "idle" }, { type: "set", c: "jobs", v: "idle" }, { type: "setDefault", on: true }, { type: "batch" });
  assert.equal(s.batch!.spins, BATCH);
  assert.ok(s.done.includes("defaultSpin"));
  const once = run(init(), { type: "set", c: "done", v: "idle" }, { type: "set", c: "jobs", v: "idle" }, { type: "setDefault", on: true }, { type: "once" });
  assert.equal(once.trace!.kind, "default");
  assert.equal(once.status, "running");
});

test("select: a parked select wakes on the first channel to fire and dequeues its other sudogs", () => {
  let s = run(init(), { type: "set", c: "done", v: "idle" }, { type: "set", c: "jobs", v: "idle" }, { type: "set", c: "retries", v: "nil" }, { type: "once" });
  assert.equal(s.status, "parked");
  assert.deepEqual(s.parkedOn, ["tick", "done", "jobs"], "no sudog on the nil channel");
  // running again while parked does nothing
  assert.equal(run(s, { type: "once" }), s);
  // the nil channel's variable changing does not wake the parked select
  s = run(s, { type: "set", c: "retries", v: "ready" });
  assert.equal(s.status, "parked");
  s = run(s, { type: "set", c: "tick", v: "ready" });
  assert.equal(s.status, "running");
  assert.equal(s.trace!.kind, "wake");
  assert.equal(s.trace!.winner, "tick");
  assert.deepEqual(s.trace!.dequeued, ["done", "jobs"]);
  assert.ok(s.done.includes("wake"));
});

test("select: all cases nil and no default parks on nothing", () => {
  const s = run(init(), ...(["done", "jobs", "retries", "tick"] as Cid[]).map((c): Action => ({ type: "set", c, v: "nil" })), { type: "once" });
  assert.equal(s.trace!.kind, "forever");
  const b = runBatch({ done: "nil", jobs: "nil", retries: "nil", tick: "nil" }, "naive", false, false, SEED).batch;
  assert.equal(b.parkedAt, 1);
  assert.equal(b.forever, true);
});

test("select: time.After in the loop never fires while pushes arrive faster than its timeout", () => {
  for (const ms of [300, 600, 900]) {
    const a = flushRun(ms, "after");
    const t = flushRun(ms, "ticker");
    assert.equal(a.flushes, 0, `${ms} ms`);
    assert.ok(a.stranded > 0);
    assert.ok(a.timers > 10);
    assert.equal(t.flushes, 10);
    assert.equal(t.timers, 1);
    assert.ok(t.maxWaitMs <= 1000);
  }
  const slow = flushRun(1400, "after");
  assert.ok(slow.flushes > 0, "with gaps over 1 s it does fire");
});

test("select: invalid states are ignored and reset restores the start", () => {
  const s = init();
  assert.equal(step(s, { type: "set", c: "done", v: "ready" }), s, "ctx.Done() is only ever closed, never sent on");
  assert.equal(step(s, { type: "set", c: "tick", v: "closed" }), s);
  assert.deepEqual(run(s, { type: "batch" }, { type: "reset" }), init());
});
