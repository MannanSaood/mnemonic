import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, ANSWER, compile, init, run, step, traceOf, type Action, type Config, type State } from "../src/playgrounds/rust-iterators/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const set = (patch: Partial<Config>): Action => ({ type: "set", patch });
const RUN: Action = { type: "run" };

test("rust-iterators: a chain with no loop buys nothing, as the prediction says", () => {
  const s = play(init(), { type: "guess", guess: "none" }, RUN);
  assert.deepEqual(traceOf(s)!.events, []);
  assert.equal(s.guess, ANSWER);
  assert.ok(s.revealed && s.done.includes("none"));
});

test("rust-iterators: with the loop, one invoice goes through every step before the next is read", () => {
  const s = play(init(), set({ loop: true }), { type: "ask" });
  assert.deepEqual(traceOf(s)!.events.map((e) => e.lane + e.id), ["read1", "late1", "score1", "read2", "late2", "read3", "late3", "score3", "loop3"]);
});

test("rust-iterators: take(2) stops the lookups at 4, and asking again reads nothing more", () => {
  let s = play(init(), set({ loop: true }), { type: "ask" }, { type: "ask" });
  const before = traceOf(s)!.events.length;
  s = step(s, { type: "ask" });
  const t = traceOf(s)!;
  assert.ok(t.ended);
  assert.equal(t.events.length, before);
  assert.equal(t.lookups, 4);
  assert.deepEqual(t.held, [3, 6]);
  assert.ok(s.done.includes("four"));
  assert.equal(step(s, { type: "ask" }), s);
});

test("rust-iterators: a collect after the lookup buys all 8, even with no loop", () => {
  const s = play(init(), set({ collectScore: true }), RUN);
  assert.equal(traceOf(s)!.lookups, 8);
  assert.equal(s.revealed, false, "this run does not answer the prediction");
  const l = play(s, set({ loop: true }), RUN);
  assert.deepEqual([traceOf(l)!.lookups, traceOf(l)!.held.length], [8, 2]);
  assert.ok(l.done.includes("eight"));
});

test("rust-iterators: a collect after the first filter reads everything but still stops the lookups", () => {
  const t = run({ ...init().config, loop: true, collectLate: true }, ALL);
  assert.equal(t.events.filter((e) => e.lane === "read").length, 12);
  assert.equal(t.lookups, 4);
});

test("rust-iterators: without take all four risky invoices are held", () => {
  assert.deepEqual(run({ ...init().config, loop: true, take: 0 }, ALL).held, [3, 6, 8, 11]);
});

test("rust-iterators: the compiler stops a write through iter and a use after into_iter", () => {
  const base = { ...init().config, loop: true };
  assert.equal(compile({ ...base, form: "iter" })?.code, "E0594");
  assert.equal(compile({ ...base, form: "iter", loop: false }), null);
  assert.equal(compile({ ...base, form: "into_iter" })?.code, "E0382");
  assert.equal(compile({ ...base, form: "into_iter", after: false }), null);
  const s = play(init(), set({ form: "into_iter", loop: true }), RUN);
  assert.equal(traceOf(s), null);
  assert.ok(s.done.includes("moved"));
});

test("rust-iterators: reset", () => assert.deepEqual(play(init(), set({ loop: true }), RUN, { type: "reset" }), init()));
