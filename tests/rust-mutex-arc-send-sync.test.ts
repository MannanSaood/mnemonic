import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, compiles, init, runOf, simulate, step, verdict, type Action, type Cell, type Handle, type State } from "../src/playgrounds/rust-mutex-arc-send-sync/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const FIX: Action[] = [{ type: "handle", handle: "Arc" }, { type: "cell", cell: "Mutex" }];
const RUN: Action = { type: "run" };
const DAY = { acme: false, birch: true, cedar: true };

test("rust-mutex-arc-send-sync: only Arc with Mutex compiles, and each refusal has its own reason", () => {
  const codes = (["Rc", "Arc"] as Handle[]).flatMap((h) => (["plain", "RefCell", "Mutex"] as Cell[]).map((c) => verdict(h, c).code ?? "ok"));
  assert.deepEqual(codes, ["E0277", "E0277", "E0277", "E0596", "E0277", "ok"]);
  const s = init();
  assert.equal(compiles(s), false);
  assert.equal(step(s, RUN), s, "a program that does not compile does not run");
  assert.ok(play(s, ...FIX).done.includes("types"));
});

test("rust-mutex-arc-send-sync: a guard kept through the login makes cached partners wait for it", () => {
  const s = play(init(), ...FIX, { type: "guess", guess: "login" }, RUN);
  const r = runOf(s);
  assert.equal(r.lanes[1].waited, 602 - 50);
  assert.equal(r.lanes[2].waited, 603 - 100);
  assert.equal(r.logins, 1, "the second acme request finds the token");
  assert.equal(s.guess, ANSWER);
  assert.ok(s.revealed && s.done.includes("stall"));
});

test("rust-mutex-arc-send-sync: dropping the guard first means nobody waits, and acme logs in twice", () => {
  const s = play(init(), ...FIX, { type: "guard", guard: "short" }, RUN);
  const r = runOf(s);
  assert.equal(r.worst, 0);
  assert.equal(r.logins, 2);
  assert.equal(r.locked, 6);
  assert.ok(s.done.includes("free") && s.done.includes("twice"));
  assert.equal(s.revealed, false);
});

test("rust-mutex-arc-send-sync: the wait grows with the login under a held guard only", () => {
  assert.equal(simulate("held", DAY, 1500).worst - simulate("held", DAY, 600).worst, 900);
  assert.equal(simulate("short", DAY, 1500).worst, 0);
});

test("rust-mutex-arc-send-sync: with every token cached the two versions behave the same", () => {
  const all = { acme: true, birch: true, cedar: true };
  assert.deepEqual(simulate("held", all, 600), simulate("short", all, 600));
});

test("rust-mutex-arc-send-sync: the lock is never held by two threads at once", () => {
  for (const guard of ["held", "short"] as const) for (let m = 0; m < 8; m++) {
    const r = simulate(guard, { acme: !!(m & 1), birch: !!(m & 2), cedar: !!(m & 4) }, 200);
    const held = r.lanes.flatMap((l) => l.segments.filter((x) => x.kind === "hold" || x.locked).map((x) => ({ ...x, id: l.id })));
    for (const a of held) for (const b of held) if (a.id !== b.id) assert.ok(a.to <= b.from || b.to <= a.from);
  }
});

test("rust-mutex-arc-send-sync: changing a setting clears the run, reset clears everything", () => {
  const s = play(init(), ...FIX, RUN);
  assert.equal(step(s, { type: "loginMs", ms: 200 }).ran, false);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
