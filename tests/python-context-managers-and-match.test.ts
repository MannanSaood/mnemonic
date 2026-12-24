import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, MERCHANTS, WAYS, init, outcome, revealed, source, step, type Action, type State,
} from "../src/playgrounds/python-context-managers-and-match/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s.runs);

test("python-context-managers-and-match: scenario, an early return skips a release at the end", () => {
  const s = play(init(), { type: "run" });
  assert.deepEqual([s.last!.outcome.held, s.last!.outcome.heard, s.last!.outcome.paid], [true, false, 2]);
  assert.ok(met(s, "leak"));
  assert.equal(outcome({ way: "break", cleanup: "manual", at: 3 }).held, false, "break only leaves the loop");
});

test("python-context-managers-and-match: with frees the lease on every way out", () => {
  for (const way of WAYS) for (const cleanup of ["none", "count"] as const) {
    const o = outcome({ way, cleanup, at: 3 });
    assert.equal(o.held, false);
    assert.equal(o.events.filter((e) => e.kind === "exit").length, 1);
  }
});

// The same table as printed by CPython 3.13 and 3.14: paid, "done" logged, exception heard.
test("python-context-managers-and-match: outcomes match a run in CPython", () => {
  const row = (cleanup: "none" | "count", way: (typeof WAYS)[number]) => { const o = outcome({ way, cleanup, at: 3 }); return [o.paid, o.done, o.heard]; };
  assert.deepEqual(row("none", "end"), [8, true, false]);
  assert.deepEqual(row("none", "return"), [2, false, false]);
  assert.deepEqual(row("none", "break"), [2, true, false]);
  assert.deepEqual(row("none", "raise"), [2, false, true]);
  assert.deepEqual(row("count", "return"), [2, false, false]);
  assert.deepEqual(row("count", "break"), [2, true, false]);
  assert.deepEqual(row("count", "raise"), [2, true, false]);
});

test("python-context-managers-and-match: scenario, a true return value hides the exception", () => {
  const s = play(init(), { type: "cleanup", cleanup: "count" }, { type: "way", way: "raise" }, { type: "guess", guess: "error" }, { type: "run" });
  assert.ok(revealed(s) && met(s, "hide"));
  assert.equal(s.last!.outcome.hidden, true);
  assert.equal(MERCHANTS - s.last!.outcome.paid, 6);
  assert.equal(play(s, { type: "guess", guess: "done" }).guess, "error", "the guess is final");
});

test("python-context-managers-and-match: scenario, plain with is safe on all early ways out", () => {
  let s = play(init(), { type: "cleanup", cleanup: "none" });
  for (const way of ["return", "break", "raise"] as const) s = play(s, { type: "way", way }, { type: "run" });
  assert.ok(met(s, "safe"));
  assert.ok(s.runs.every((r) => !r.outcome.held && !r.outcome.hidden));
});

test("python-context-managers-and-match: source follows the settings, the slider is clamped, reset restores", () => {
  assert.deepEqual(source({ way: "break", cleanup: "manual", at: 3 }).job, ["lease.acquire()", "for merchant in merchants:", "    if limit_reached(): break", "    pay(merchant)", "lease.release()", 'log.info("payouts done")']);
  assert.equal(source({ way: "end", cleanup: "none", at: 3 }).job[1], "    for merchant in merchants:");
  const s = play(init(), { type: "at", at: 99 });
  assert.equal(s.config.at, MERCHANTS);
  assert.deepEqual(play(s, { type: "run" }, { type: "reset" }), init());
});
