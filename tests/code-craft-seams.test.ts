import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPS, caught, code, cost, init, runTests, safe, smallest, step, type Action, type Move, type Moves, type State } from "../src/playgrounds/code-craft-seams/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const all = (m: Move): Moves => ({ clock: m, card: m, mail: m });
const setAll = (move: Move): Action[] => DEPS.map((dep) => ({ type: "move", dep, move }));
const status = (m: Moves, v: "old" | "slip" | "right" = "old") => runTests(m, v).checks.map((c) => c.status);

test("seams: testing the function as it is charges real cards and emails real people", () => {
  const s = go(init(), { type: "run" });
  assert.deepEqual([s.charged, s.mailed], [2, 2]);
  assert.deepEqual(s.last!.checks.map((c) => c.status), ["blind", "blind", "blind", "blind", "blind"]);
  assert.equal(safe(s), false);
});

test("seams: test flags are cheap and touch nothing real, but the test cannot see a decline", () => {
  const r = runTests(all("flag"), "old");
  assert.deepEqual([r.charged, r.mailed], [0, 0]);
  assert.deepEqual(r.checks.map((c) => c.status), ["blind", "pass", "blind", "blind", "blind"]);
  assert.deepEqual(cost(all("flag")), { lines: 3, callers: 0 });
});

test("seams: swapping, default arguments and an interface all give a full test, at different prices", () => {
  for (const m of ["swap", "arg", "type"] as Move[]) assert.ok(status(all(m)).every((s) => s === "pass"), m);
  assert.deepEqual(cost(all("swap")), { lines: 0, callers: 0 });
  assert.deepEqual(cost(all("arg")), { lines: 4, callers: 0 });
  assert.deepEqual(cost(all("type")), { lines: 4, callers: 5 });
});

test("seams: the smallest edit depends on whether modules can be swapped", () => {
  assert.deepEqual(smallest("dynamic"), { lines: 0, callers: 0 });
  assert.deepEqual(smallest("compiled"), { lines: 4, callers: 0 });
  const s = go(init(), ...setAll("swap"), { type: "world", world: "compiled" });
  assert.deepEqual(s.moves, all("leave"));
  assert.equal(go(s, { type: "move", dep: "card", move: "swap" }), s);
});

test("seams: with seams in place the slip is caught, corrected and shipped", () => {
  let s = go(init(), ...setAll("swap"), { type: "run" });
  assert.ok(safe(s));
  s = go(s, { type: "change" }, { type: "run" });
  assert.ok(caught(s));
  assert.deepEqual(s.last!.checks.filter((c) => c.status === "fail").map((c) => [c.name, c.detail]), [["Declined: next charge date", "expected 4 Mar, got 31 Mar"]]);
  s = go(s, { type: "correct" }, { type: "run" });
  assert.ok(s.last!.checks.every((c) => c.status === "pass"));
  s = go(s, { type: "ship" });
  assert.equal(s.shipped, true);
  assert.equal(s.version, "right");
  assert.deepEqual([s.charged, s.mailed], [0, 0]);
});

test("seams: with flags the slip ships, because no check could see it", () => {
  let s = go(init(), ...setAll("flag"), { type: "change" }, { type: "run" });
  assert.equal(caught(s), false);
  assert.equal(go(s, { type: "correct" }), s);
  s = go(s, { type: "ship" });
  assert.equal(s.version, "slip");
});

test("seams: the clock alone hides the slip", () => {
  const s = go(init(), ...setAll("swap"), { type: "move", dep: "clock", move: "leave" }, { type: "change" }, { type: "run" });
  assert.equal(caught(s), false);
  assert.equal(s.last!.checks[3].status, "blind");
});

test("seams: the code on screen marks exactly the untested lines that were edited", () => {
  for (const m of ["leave", "flag", "swap", "arg", "type"] as Move[]) {
    const s = go(init(), ...setAll(m));
    assert.equal(code(s).filter((l) => l.mark === "edited").length, cost(all(m)).lines, m);
  }
});

test("seams: nothing ships before the change, and reset starts over", () => {
  assert.equal(go(init(), { type: "ship" }).shipped, false);
  assert.deepEqual(go(init(), ...setAll("arg"), { type: "run" }, { type: "reset" }), init());
});
