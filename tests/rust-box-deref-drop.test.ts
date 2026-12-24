import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, flushed, init, lines, run, step, type Action, type State } from "../src/playgrounds/rust-box-deref-drop/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("rust-box-deref-drop: a small export uploads an empty file and returns Ok", () => {
  const s = play(init(), { type: "guess", guess: "none" }, { type: "run" });
  assert.equal(ANSWER, "none");
  assert.equal(s.outcome?.uploaded, 0);
  assert.equal(s.outcome?.error, null);
  assert.ok(s.revealed && s.done.includes("empty"));
  assert.equal(s.lost, 120);
});

test("rust-box-deref-drop: byte counts match a real BufWriter", () => {
  // rows -> bytes in the file when a program built with rustc 1.90 uploaded it
  for (const [rows, bytes] of [[120, 0], [204, 0], [205, 8160], [408, 8160], [409, 16320], [1000, 32640]]) assert.equal(flushed(rows) * 40, bytes);
});

test("rust-box-deref-drop: a large export loses only its tail", () => {
  const s = play(init(), { type: "rows", rows: 1000 }, { type: "run" });
  assert.equal(s.outcome?.uploaded, 816);
  assert.ok(s.done.includes("tail"));
});

test("rust-box-deref-drop: ending out before the upload sends every row", () => {
  for (const outEnd of ["drop", "flush"] as const) for (const rows of [120, 1000]) {
    const s = play(init(), { type: "rows", rows }, { type: "outEnd", outEnd }, { type: "run" });
    assert.equal(s.outcome?.uploaded, rows);
    assert.ok(s.done.includes("all"));
    assert.deepEqual(s.outcome?.order, ["out", "dir", "lease"]);
  }
});

test("rust-box-deref-drop: drops run in reverse order of creation", () => {
  assert.deepEqual(run(init()).order, ["out", "dir", "lease"]);
  const last = run({ ...init(), lease: "last" });
  assert.deepEqual(last.order, ["out", "lease", "dir"]);
  assert.equal(last.exposed, true);
  assert.equal(run(init()).exposed, false);
});

test("rust-box-deref-drop: let _ gives the lease back before anything else happens", () => {
  const o = run({ ...init(), lease: "underscore" });
  assert.equal(o.order[0], "lease");
  assert.equal(o.exposed, true);
  assert.equal(o.trace[1].line.id, "drop-lease");
});

test("rust-box-deref-drop: drop hides a full disk and flush reports it", () => {
  let s = play(init(), { type: "disk", full: true }, { type: "outEnd", outEnd: "drop" }, { type: "run" });
  assert.equal(s.outcome?.error, null);
  assert.equal(s.outcome?.swallowed, true);
  assert.equal(s.outcome?.uploaded, 0);
  assert.ok(!s.done.includes("silent"));
  s = play(s, { type: "outEnd", outEnd: "flush" }, { type: "run" });
  assert.match(s.outcome!.error!, /no space/);
  assert.equal(s.outcome?.uploaded, null, "the upload never ran");
  assert.deepEqual(s.outcome?.order, ["out", "dir", "lease"], "an early return drops everything");
  assert.ok(s.done.includes("silent"));
});

test("rust-box-deref-drop: a full disk shows up in the loop once the buffer overflows", () => {
  const o = run({ rows: 400, outEnd: "scope", lease: "first", diskFull: true });
  assert.ok(o.error);
  assert.deepEqual(o.order, ["out", "dir", "lease"]);
});

test("rust-box-deref-drop: every value is dropped exactly once in every setting", () => {
  for (const outEnd of ["scope", "drop", "flush"] as const) for (const lease of ["first", "last", "underscore"] as const) for (const diskFull of [true, false]) for (const rows of [20, 1000]) {
    const o = run({ rows, outEnd, lease, diskFull });
    assert.deepEqual([...o.order].sort(), ["dir", "lease", "out"]);
    assert.equal(o.trace.length, lines({ rows, outEnd, lease, diskFull }).length);
  }
});

test("rust-box-deref-drop: rows are clamped and reset starts over", () => {
  assert.equal(play(init(), { type: "rows", rows: 5000 }).rows, 1000);
  assert.deepEqual(play(init(), { type: "run" }, { type: "reset" }), init());
});
