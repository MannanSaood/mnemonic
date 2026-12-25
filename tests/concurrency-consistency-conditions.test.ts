import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CONDS, crash, everyHistory, explain, init, quietBetween, step, type Action, type Cond, type History, type State } from "../src/playgrounds/concurrency-consistency-conditions/model.ts";

const T = "concurrency-consistency-conditions: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const row = (c: Cond, h: History) => (["gauge", "flag", "both"] as const).map((x) => explain(c, h, x) !== null);

test(T + "the opening history: each part is sequentially consistent, the whole is not", () => {
  const { h } = init();
  assert.ok(crash(h));
  assert.deepEqual(row("sequential", h), [true, true, false]);
  assert.deepEqual(row("linearizable", h), [false, true, false], "the count started after the add had returned");
  assert.deepEqual(row("quiescent", h), [false, true, false]);
  assert.equal(ANSWER, "linear");
});

test(T + "scenario: overlap everything and the crash is still impossible with linearizable parts", () => {
  const s = run(init(), { type: "pick", id: "close" }, { type: "move", by: -1 }, { type: "move", by: -1 }, { type: "move", by: -1 }, { type: "pick", id: "count" }, { type: "move", by: -1 }, { type: "move", by: -1 });
  assert.deepEqual(s.h.start, { add: 0, look: 4, close: 0, count: 4 });
  const l = row("linearizable", s.h);
  assert.equal(l[0] && l[1], false);
  assert.equal(row("sequential", s.h)[2], false);
});

test(T + "scenario: one of the two sees the other, and all three conditions accept it", () => {
  const s = run(init(), { type: "answer", id: "count" });
  assert.equal(crash(s.h), false);
  for (const c of CONDS) assert.deepEqual(row(c, s.h), [true, true, true]);
});

test(T + "scenario: sequential ignores the clock between threads", () => {
  // the shutdown runs completely before the request, and the request does not see the flag
  const h: History = { start: { close: 0, count: 2, add: 5, look: 7 }, sawClose: false, sawAdd: true, busy: false };
  assert.deepEqual(row("sequential", h), [true, true, true]);
  assert.deepEqual(row("linearizable", h), [false, false, false]);
  assert.ok(quietBetween(h, "count", "add", ["add", "look", "close", "count"]));
  assert.deepEqual(row("quiescent", h), [false, false, false]);
});

test(T + "scenario: with many other requests the gauge is never idle, and quiescent consistency promises nothing", () => {
  const s = run(init(), { type: "busy" });
  assert.deepEqual(row("quiescent", s.h), [true, true, true]);
  assert.deepEqual(row("linearizable", s.h), [false, true, false], "the other traffic changes nothing here");
  assert.ok(everyHistory(true).crashes.quiescent > 0);
  assert.equal(everyHistory(true).gap.quiescent, 0, "it still composes");
  assert.equal(everyHistory(true).crashes.linearizable, 0);
  assert.equal(everyHistory(true).crashes.quiescent, 70);
});

test(T + "every history: only sequential consistency has a gap between the parts and the whole", () => {
  const t = everyHistory();
  assert.equal(t.total, 21 * 21 * 4);
  assert.deepEqual(t.gap, { quiescent: 0, sequential: 441, linearizable: 0 });
  assert.equal(t.crashes.linearizable, 0);
  assert.equal(t.crashes.sequential, 441);
});

test(T + "calls of one thread cannot pass each other, the guess locks, and reset clears", () => {
  let s = run(init(), { type: "pick", id: "add" });
  for (let i = 0; i < 9; i++) s = step(s, { type: "move", by: 1 });
  assert.equal(s.h.start.add, 2);
  s = run(s, { type: "guess", guess: "yes" }, { type: "judge" }, { type: "guess", guess: "linear" });
  assert.equal(s.guess, "yes");
  assert.deepEqual(run(s, { type: "every" }, { type: "reset" }), init());
});
