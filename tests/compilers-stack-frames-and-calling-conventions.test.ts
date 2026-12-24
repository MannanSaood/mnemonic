import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDS, ORDER, PLACES, init, program, rightTotal, run, safePlaces, step, type Action, type Build, type Config, type Place, type State } from "../src/playgrounds/compilers-stack-frames-and-calling-conventions/model.ts";

const cfg = (place: Place, build: Build, more: Partial<Config> = {}): Config => ({ place, build, forgot: false, subtotal: 1000, ...more });
const kinds = (p: Place) => BUILDS.map((b) => run(cfg(p, b)).outcome.kind);
const play = (...a: Action[]) => a.reduce<State>(step, init());

test("calling convention: a value left in rcx survives only the builds that do not use it", () => {
  assert.deepEqual(kinds("rcx"), ["ok", "amount", "ok"]);
  // the same numbers as the real code gave on an x86-64 CPU
  assert.equal(run(cfg("rcx", "1")).outcome.amount, 1250);
  assert.equal(run(cfg("rcx", "2")).outcome.amount, 254);
});

test("calling convention: rbx without a save is right for total and wrong for its caller", () => {
  assert.deepEqual(kinds("rbx"), ["order", "order", "order"]);
  assert.deepEqual(run(cfg("rbx", "2")).outcome, { kind: "order", amount: 1250, order: 1000 });
});

test("calling convention: both saved places work with every build and every subtotal", () => {
  for (const p of ["rcx-saved", "rbx-saved"] as Place[]) for (const b of BUILDS) for (const subtotal of [1000, 2400, 8000])
    assert.deepEqual(run(cfg(p, b, { subtotal })).outcome, { kind: "ok", amount: rightTotal(subtotal), order: ORDER });
});

test("calling convention: the stack is empty after a good run, and a forgotten pop crashes at ret", () => {
  for (const p of PLACES) for (const b of BUILDS) {
    const { moments } = run(cfg(p, b));
    assert.equal(moments[moments.length - 1].stack.length, 0);
  }
  const r = run(cfg("rbx-saved", "1", { forgot: true }));
  assert.equal(r.outcome.kind, "crash");
  assert.match(r.moments[r.moments.length - 1].note, /finds 7041, which is saved rbx/);
  assert.equal(run(cfg("rcx-saved", "2", { forgot: true })).outcome.kind, "crash");
});

test("calling convention: guided scenarios reach their goals", () => {
  let s = play({ type: "run" }, { type: "build", build: "2" }, { type: "run" });
  assert.equal(s.goals.silent, true);
  s = step(step(s, { type: "place", place: "rbx" }), { type: "run" });
  assert.equal(s.goals.order, true);
  s = step(s, { type: "place", place: "rbx-saved" });
  for (const build of BUILDS) s = step(step(s, { type: "build", build }), { type: "run" });
  assert.equal(s.goals.all, true);
  assert.deepEqual(safePlaces(s), ["rbx-saved"]);
  s = step(step(s, { type: "forgot" }), { type: "run" });
  assert.equal(s.goals.crash, true);
  assert.deepEqual(safePlaces(s), ["rbx-saved"]); // a deliberate mistake does not rewrite the table
});

test("calling convention: stepping equals running, and forgetting needs something saved", () => {
  let a = init();
  while (!a.done) a = step(a, { type: "step" });
  assert.deepEqual(a, play({ type: "run" }));
  assert.equal(step(a, { type: "step" }), a);
  const s = init();
  assert.equal(step(s, { type: "forgot" }), s);
  const t = play({ type: "place", place: "rbx-saved" }, { type: "forgot" }, { type: "place", place: "rbx" });
  assert.equal(t.forgot, false);
  assert.deepEqual(play({ type: "run" }, { type: "subtotal", subtotal: 2400 }).seen, {});
});

test("calling convention: every moment points at an instruction and explains it", () => {
  for (const p of PLACES) for (const b of BUILDS) {
    const c = program(cfg(p, b));
    for (const m of run(cfg(p, b)).moments) { assert.ok(c[m.pc]); assert.ok(m.note.length > 10); }
  }
});
