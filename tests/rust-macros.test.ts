import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, BODY, CHALLENGES, build, charges, copies, init, step, type Action, type Body, type State } from "../src/playgrounds/rust-macros/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const send: Action = { type: "webhook" };

test("rust-macros: the compiler asks for code(), and for nothing else", () => {
  assert.deepEqual(build([]), { ok: true, known: false, tiles: 2 });
  const e = build(["enum"]);
  assert.ok(!e.ok && e.code === "E0004");
  const n = build(["parse"]);
  assert.ok(!n.ok && n.code === "E0599");
  assert.deepEqual(build(["enum", "code"]), { ok: true, known: false, tiles: 2 });
  assert.deepEqual(build(["enum", "code", "parse", "all"]), { ok: true, known: true, tiles: 3 });
});

test("rust-macros: one line of the macro reaches all four places", () => {
  const s = play(init(), { type: "way", way: "macro" }, { type: "line" }, send);
  assert.deepEqual(s.shot?.build, { ok: true, known: true, tiles: 3 });
  assert.equal(s.shot?.edits, 1);
});

test("rust-macros: the expansion shows as many copies as the model counts", () => {
  for (const b of ["fn", "paste", "let"] as Body[]) assert.equal(BODY[b].out.join("\n").split("charge(order)").length - 1, copies(b));
});

test("rust-macros: only the double paste charges twice, and only above the limit", () => {
  assert.equal(charges("paste", 500), 2);
  assert.equal(charges("paste", 300), 1);
  assert.equal(charges("let", 500), 1);
  assert.equal(charges("fn", 500), 1);
  assert.equal(ANSWER, "twice");
});

test("rust-macros: the guided scenarios meet every challenge", () => {
  let s = play(init(), { type: "add", place: "enum" }, { type: "add", place: "code" }, send);
  assert.ok(s.done.includes("forgot"));
  s = play(s, { type: "way", way: "macro" }, { type: "line" }, send, { type: "job", job: "argument" }, { type: "run" });
  assert.ok(s.revealed);
  s = play(s, { type: "body", body: "let" }, { type: "run" });
  assert.equal(s.done.length, CHALLENGES.length);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
