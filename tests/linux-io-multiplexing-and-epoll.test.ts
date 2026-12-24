import { test } from "node:test";
import assert from "node:assert/strict";
import { init, pending, replay, step, type Action, type State } from "../src/playgrounds/linux-io-multiplexing-and-epoll/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const now = (s: State) => replay(s.moves, s.design, s.count);
const send = (conn: number): Action => ({ type: "send", conn });

test("epoll: edge-triggered with one read leaves 6 of 10 KB, and running again changes nothing", () => {
  let s = run(init(), { type: "predict", value: "6" }, send(0), { type: "run" });
  assert.equal(s.revealed, true);
  assert.equal(now(s).waiting, 6);
  assert.equal(now(s).calls, 3, "wait, read, wait");
  assert.equal(pending(s), false);
  assert.equal(step(s, { type: "run" }), s);
  // More data on the same connection is a new change, and still only one read.
  s = run(s, { type: "size", value: 2 }, send(0), { type: "run" });
  assert.equal(now(s).waiting, 4);
  assert.equal(now(s).delivered, 8);
});

test("epoll: a message on another connection does not free the stuck one", () => {
  const s = run(init(), send(0), { type: "run" }, { type: "size", value: 2 }, send(3), { type: "run" });
  assert.equal(now(s).conns[0].waiting, 6);
  assert.equal(now(s).conns[3].waiting, 0);
});

test("epoll: level-triggered, and edge-triggered with a full drain, both read everything", () => {
  const s = run(init(), send(0), { type: "run" });
  const level = now(step(s, { type: "design", value: "level" }));
  assert.deepEqual([level.waiting, level.calls], [0, 7]);
  const drain = now(step(s, { type: "design", value: "edge-drain" }));
  assert.deepEqual([drain.waiting, drain.calls, drain.empty], [0, 6, 1]);
});

test("epoll: trying every connection grows with the idle ones, epoll does not", () => {
  const moves = run(init(), send(0), { type: "run" }).moves;
  assert.deepEqual([8, 1000, 10000].map((n) => replay(moves, "try", n).calls), [32, 4000, 40000]);
  assert.deepEqual([8, 1000, 10000].map((n) => replay(moves, "edge-drain", n).calls), [6, 6, 6]);
});

test("epoll: two messages before the loop runs are one event", () => {
  const s = run(init(), { type: "size", value: 2 }, send(1), send(1), { type: "run" });
  assert.deepEqual([now(s).waiting, now(s).calls], [0, 3]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
