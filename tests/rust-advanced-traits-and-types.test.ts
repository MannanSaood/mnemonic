import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CHALLENGES, START, compile, dollars, init, plain, step, type Action, type Expr, type State, type Ty } from "../src/playgrounds/rust-advanced-traits-and-types/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "compile" };
const write = (out: Ty): Action => ({ type: "write", out });
const secs: Expr = { left: "PerMinute", op: "*", right: "Seconds" };

test("rust-advanced-traits-and-types: u64 bills 60 times too much, newtypes refuse", () => {
  assert.equal(dollars(plain(secs, 10)), "$18.00");
  assert.deepEqual(compile(START, secs, 10), { ok: false, code: "E0308", text: "expected `Minutes`, found `Seconds`" });
});

test("rust-advanced-traits-and-types: the error follows the number of rows", () => {
  const none = compile(START, { left: "Seconds", op: "+", right: "Seconds" }, 10);
  assert.ok(!none.ok && none.code === "E0369");
  const two = compile([...START, { ...secs, out: "Cents" }], { ...secs, right: "Cents" }, 10);
  assert.ok(!two.ok && two.code === "E0277");
});

test("rust-advanced-traits-and-types: a new right side is a new row, and the old one still works", () => {
  const s = play(init(), go, write("Cents"), go);
  assert.deepEqual(s.last, { kind: "compile", result: { ok: true, out: "Cents", value: 30 } });
  assert.deepEqual(compile(s.rows, { ...secs, right: "Minutes" }, 10), { ok: true, out: "Cents", value: 30 });
});

test("rust-advanced-traits-and-types: the same pair cannot have a second output", () => {
  const s = play(init(), { type: "right", ty: "Minutes" }, write("Seconds"));
  assert.equal(s.last?.kind, "conflict");
  assert.equal(s.rows.length, 2);
  assert.ok(s.revealed);
  assert.equal(ANSWER, "first");
  // Once the first row is deleted, the other output is accepted.
  assert.equal(play(s, { type: "remove", i: 0 }, write("Seconds")).rows.length, 2);
});

test("rust-advanced-traits-and-types: the guided scenarios meet every challenge", () => {
  const s = play(init(), go, write("Cents"), go, { type: "right", ty: "Minutes" }, write("Seconds"), { type: "op", op: "+" }, { type: "left", ty: "Cents" }, go);
  assert.equal(s.done.length, CHALLENGES.length);
  assert.deepEqual(play(s, { type: "reset" }), init());
});

test("rust-advanced-traits-and-types: the length stays in range", () => {
  assert.equal(play(init(), { type: "minutes", n: NaN }).minutes, 1);
  assert.equal(play(init(), { type: "minutes", n: 500 }).minutes, 120);
});
