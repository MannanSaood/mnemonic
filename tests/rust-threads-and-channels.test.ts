import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, TOTAL, canStep, hung, init, senders, step, textOf, workerOf, wrong, type Action, type State, type Thread } from "../src/playgrounds/rust-threads-and-channels/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go = (...ts: Thread[]): Action[] => ts.map((thread) => ({ type: "step", thread }));
const FIN: Action = { type: "finish" };

test("rust-threads-and-channels: main's own sender keeps the loop waiting, as the prediction says", () => {
  const s = play(init(), { type: "guess", guess: "waits" }, FIN);
  assert.ok(hung(s));
  assert.equal(s.written.length, TOTAL);
  assert.deepEqual(senders(s), ["main"]);
  assert.equal(s.guess, ANSWER);
  assert.ok(s.revealed && s.done.includes("hang"));
  assert.equal(canStep(s, "main"), false);
});

test("rust-threads-and-channels: dropping it before the loop ends the loop and loses nothing", () => {
  const s = play(init(), { type: "dropAt", dropAt: "before" }, ...go("main"));
  assert.deepEqual(senders(s), ["A", "B"]);
  const e = step(s, FIN);
  assert.equal(e.main, "ended");
  assert.deepEqual(e.written.map((w) => w.got).sort(), ["101,420.00", "102,35.50", "201,99.00", "202,310.25"]);
  assert.ok(e.done.includes("exit") && e.done.includes("early"));
});

test("rust-threads-and-channels: a drop placed after the loop is never reached", () => {
  const s = play(init(), { type: "dropAt", dropAt: "after" }, FIN);
  assert.ok(hung(s) && s.mainTx);
});

test("rust-threads-and-channels: the loop still drains the queue after the last sender is gone", () => {
  let s = play(init(), { type: "dropAt", dropAt: "before" }, ...go("A", "A", "A", "A", "A", "B", "B", "B", "B", "B", "main"));
  assert.equal(senders(s).length, 0);
  assert.equal(s.queue.length, 4);
  s = play(s, ...go("main", "main", "main", "main"));
  assert.equal(s.main, "loop");
  assert.equal(play(s, ...go("main")).main, "ended");
});

test("rust-threads-and-channels: sending moves the row out of the worker, a clone leaves it there", () => {
  assert.equal(workerOf(play(init(), ...go("A", "A")), "A").buf, null);
  const c = play(init(), { type: "way", way: "clone" }, ...go("A", "A"));
  assert.equal(workerOf(c, "A").buf, "101,420.00");
  assert.equal(play(c, FIN).copies, TOTAL);
  assert.equal(wrong(play(c, FIN)), 0);
});

test("rust-threads-and-channels: reusing a sent row does not compile, so nothing runs", () => {
  const s = play(init(), { type: "way", way: "reuse" }, ...go("A"));
  assert.ok(s.error);
  assert.equal(s.workers[0].pc, 0);
});

test("rust-threads-and-channels: a shared buffer changes a queued row, unless main is quick", () => {
  const s = play(init(), { type: "way", way: "shared" }, ...go("A", "A", "A"));
  assert.equal(textOf(s, s.queue[0]), "102,35.50");
  const w = play(s, ...go("main"));
  assert.equal(wrong(w), 1);
  assert.ok(w.done.includes("corrupt"));
  const quick = play(init(), { type: "way", way: "shared" }, ...go("A", "A", "main", "A", "A", "main", "B", "B", "main", "B", "B", "main"));
  assert.equal(wrong(quick), 0, "the same code is right in another order, which is why a test can pass");
});

test("rust-threads-and-channels: reset", () => assert.deepEqual(play(init(), FIN, { type: "reset" }), init()));
