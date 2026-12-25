import { test } from "node:test";
import assert from "node:assert/strict";
import { PER_SECOND, found, init, saved, step, type Action, type State } from "../src/playgrounds/computer-architecture-exceptions-and-interrupts/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go: Action = { type: "go" };
const at = (line: number): Action => ({ type: "resume", line });
const handler = (value: "log" | "second" | "skip" | "none"): Action => ({ type: "handler", value });

test("saved address: returning where the CPU would sends one correct receipt", () => {
  let s = play(init(), go);
  const kinds: string[] = [];
  while (s.stop) { kinds.push(s.stop.kind); s = step(s, at(saved(s.stop))); }
  assert.deepEqual(kinds, ["fault", "interrupt", "trap"]);
  assert.deepEqual(s.receipts, [300]);
  assert.ok(s.picks.every((p) => p.right) && found(s).right);
});

test("saved address: skipping the faulting load bills 0", () => {
  const s = play(init(), go, at(1), at(2), at(4));
  assert.deepEqual(s.receipts, [0]);
  assert.ok(found(s).zero && !found(s).right);
});

test("saved address: repeating the add after an interrupt doubles the total", () => {
  assert.deepEqual(play(init(), go, at(0), at(1), at(4)).receipts, [600]);
});

test("saved address: repeating the system call sends again, and the run is stopped in the end", () => {
  const s = play(init(), go, at(0), at(2), at(3));
  assert.deepEqual(s.receipts, [300]);
  assert.equal(s.stop?.kind, "trap");
  assert.ok(found(play(s, at(4))).twice);
  assert.equal(play(s, at(3), at(3), at(3)).ended, "killed");
});

const zero = play(init(), { type: "again", parts: 0 }, go, at(0), at(2));

test("saved address: a logging handler returns to the same fault forever", () => {
  assert.equal(zero.stop?.kind, "error");
  const s = play(zero, handler("log"), handler("second"));
  assert.equal(s.handled, PER_SECOND + 1);
  assert.deepEqual(s.stop, zero.stop);
  assert.deepEqual(s.receipts, []);
  assert.ok(found(s).stuck);
});

test("saved address: skipping the division sends a wrong receipt, dying sends none", () => {
  assert.deepEqual(play(zero, handler("skip"), at(4)).receipts, [0]);
  const s = play(zero, handler("none"));
  assert.equal(s.ended, "killed");
  assert.deepEqual(s.receipts, []);
});

test("saved address: actions that make no sense are ignored, and reset starts over", () => {
  assert.deepEqual(step(init(), at(2)), init());
  assert.deepEqual(step(zero, at(3)), zero);
  assert.deepEqual(step(zero, { type: "reset" }), init());
});
