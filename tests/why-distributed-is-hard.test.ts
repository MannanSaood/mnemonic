import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEADLINE, FAULTS, challengeDone, canRun, currentRun, init, logsLie, outcome, sameSymptom, simulate, step, tally,
  type Action, type Fault, type State,
} from "../src/playgrounds/why-distributed-is-hard/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
/** Run one checkout through a fault, guess, and reveal. */
const play = (s: State, fault: Fault | undefined, guess?: number): State =>
  run(s, { type: "run", fault }, ...(guess === undefined ? [] : [{ type: "guess", charges: guess } as Action]), { type: "reveal" });

test("why-distributed: six different faults produce the same symptom on the checkout's side", () => {
  const timeouts = FAULTS.filter((f) => simulate(f).saw === "timeout");
  assert.deepEqual(timeouts, ["dropRequest", "dropReply", "delayRequest", "gcPause", "crashBefore", "crashAfter"]);
  for (const f of timeouts) {
    const r = simulate(f);
    assert.equal(r.doneAt, DEADLINE);
    // the checkout's own events are identical: send, then its timer
    const mine = r.events.filter((e) => e.lane === "checkout" && e.kind !== "late").map((e) => [e.t, e.kind]);
    assert.deepEqual(mine, [[0, "send"], [DEADLINE, "timeout"]]);
  }
});

test("why-distributed: behind the identical timeouts, the card was charged in four of six", () => {
  const charged = (f: Fault) => simulate(f).charges;
  assert.equal(charged("dropRequest"), 0);
  assert.equal(charged("crashBefore"), 0);
  assert.equal(charged("dropReply"), 1);
  assert.equal(charged("crashAfter"), 1);
  assert.equal(charged("delayRequest"), 1);
  assert.equal(charged("gcPause"), 1);
});

test("why-distributed: drop the request, then the reply: same timeout, different truth (scenario 1)", () => {
  let s = play(init(), "dropRequest", 0);
  s = play(s, "dropReply", 0);
  const [a, b] = s.runs;
  assert.equal(a.saw, b.saw);
  assert.equal(a.charges, 0);
  assert.equal(b.charges, 1);
  assert.ok(challengeDone(s, "twins"));
  assert.equal(tally(s).wrongGuesses, 1);
});

test("why-distributed: a delayed request or a GC pause charges after the checkout gave up (scenario 2)", () => {
  for (const f of ["delayRequest", "gcPause"] as const) {
    const r = simulate(f);
    assert.ok(r.lateCharge, f);
    const c = r.events.find((e) => e.kind === "charge")!;
    assert.ok(c.t > DEADLINE, f);
  }
  const s = play(init(), "gcPause");
  assert.ok(challengeDone(s, "late"));
  assert.equal(tally(s).late, 1);
});

test("why-distributed: the provider's slow clock makes merged logs put the late charge before the timeout", () => {
  assert.ok(logsLie(simulate("delayRequest")));
  assert.ok(logsLie(simulate("gcPause")));
  assert.ok(!logsLie(simulate("dropReply")));
  assert.ok(!logsLie(simulate("none")));
});

test("why-distributed: retry once is right only when nothing was charged (scenario 3)", () => {
  for (const f of FAULTS) {
    const r = simulate(f);
    if (r.saw !== "timeout") continue;
    const o = outcome(r, "retry");
    assert.equal(o.charges, r.charges + 1, f);
    assert.equal(o.right, r.charges === 0, f);
  }
});

test("why-distributed: treating a timeout as failed lies whenever the card was charged", () => {
  const o = outcome(simulate("dropReply"), "declined");
  assert.equal(o.told, "failed");
  assert.equal(o.charges, 1);
  assert.ok(!o.right);
  assert.ok(outcome(simulate("dropRequest"), "declined").right);
});

test("why-distributed: unknown-then-check-later gets every timeout right", () => {
  for (const f of FAULTS) {
    const r = simulate(f);
    if (r.saw === "timeout") assert.ok(outcome(r, "unknown").right, f);
  }
});

test("why-distributed: a resent copy charges twice behind a 201, and no client rule catches it", () => {
  const r = simulate("duplicate");
  assert.equal(r.saw, "ok");
  assert.equal(r.charges, 2);
  for (const p of ["declined", "retry", "unknown"] as const) assert.ok(!outcome(r, p).right);
  const s = play(init(), "duplicate", 1);
  assert.ok(challengeDone(s, "okLies"));
  assert.equal(tally(s).okButDoubled, 1);
});

test("why-distributed: the reader's tally counts every policy's mistakes", () => {
  let s = init();
  for (const f of ["dropRequest", "dropReply", "crashAfter", "gcPause", "none"] as Fault[]) s = play(s, f, 0);
  const t = tally(s);
  assert.equal(t.runs, 5);
  assert.equal(t.timeouts, 4);
  assert.equal(t.chargedTimeouts, 3);
  assert.equal(t.wrong.declined, 3);
  assert.equal(t.wrong.retry, 3);
  assert.equal(t.wrong.unknown, 0);
  assert.equal(t.wrongGuesses, 4); // guessed "not charged" every time
  assert.deepEqual(sameSymptom(s), { notCharged: 1, charged: 3 });
});

test("why-distributed: hidden mode picks the fault, deterministically (scenario 4)", () => {
  let a = run(init(), { type: "setMode", mode: "hidden" });
  let b = run(init(), { type: "setMode", mode: "hidden" });
  for (let i = 0; i < 12; i++) {
    a = play(a, undefined, 1);
    b = play(b, undefined, 1);
  }
  assert.deepEqual(a.runs.map((r) => r.fault), b.runs.map((r) => r.fault));
  assert.ok(a.runs.every((r) => r.hidden));
  assert.ok(new Set(a.runs.map((r) => r.fault)).size >= 4, "hidden runs should vary");
  // the first three hidden checkouts all time out, with different truths behind them
  assert.deepEqual(a.runs.slice(0, 3).map((r) => [r.saw, r.charges]), [["timeout", 0], ["timeout", 0], ["timeout", 1]]);
  assert.ok(challengeDone(a, "hidden"));
  assert.equal(tally(a).hiddenGuessed, 12);
});

test("why-distributed: a new checkout waits until the last one is revealed", () => {
  let s = run(init(), { type: "run", fault: "dropReply" });
  assert.ok(!canRun(s));
  s = run(s, { type: "run", fault: "dropRequest" }, { type: "setMode", mode: "hidden" });
  assert.equal(s.runs.length, 1);
  assert.equal(s.mode, "pick");
  s = run(s, { type: "guess", charges: 1 }, { type: "reveal" });
  assert.ok(canRun(s));
  assert.equal(currentRun(s)!.guess, 1);
  assert.equal(tally(s).wrongGuesses, 0);
  // a guess after the reveal is ignored
  s = run(s, { type: "guess", charges: 0 });
  assert.equal(currentRun(s)!.guess, 1);
});

test("why-distributed: predict once, reset clears everything", () => {
  let s = run(init(), { type: "predict", value: "no" }, { type: "predict", value: "unknown" });
  assert.equal(s.prediction, "no");
  s = play(s, "dropReply", 1);
  s = run(s, { type: "reset" });
  assert.deepEqual(s, init());
});
