import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARGES, SITES, compiled, copies, init, logCost, step, total, type Action, type State } from "../src/playgrounds/rust-generics/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());
const charges = CHARGES.map((site): Action => ({ type: "site", site }));

test("generics: three closures of one result type make three copies", () => {
  const s = play(...charges);
  assert.equal(s.revealed, true);
  assert.equal(copies("generic", s.sites), 3);
  assert.equal(copies("dyn", s.sites), 1);
});

test("generics: the same function passed twice shares a copy", () => {
  assert.equal(copies("generic", ["health", "startup"]), 1);
  assert.equal(copies("generic", SITES), 6);
  assert.equal(copies("core", SITES), 6);
  assert.equal(copies("dyn", SITES), 3);
  assert.equal(compiled("generic", false, []).length, 0);
});

test("generics: the sizes are the ones rustc 1.90 gave", () => {
  const sizes = (d: "generic" | "core" | "dyn", l: boolean) => compiled(d, l, SITES).map((f) => f.lines).sort((a, b) => a - b);
  assert.deepEqual(sizes("generic", false), [158, 158, 158, 163, 170, 173]);
  assert.deepEqual(sizes("generic", true), [222, 222, 222, 227, 234, 237]);
  assert.deepEqual(sizes("core", false), [58, 99, 99, 99, 104, 111, 114]);
  assert.deepEqual(sizes("core", true), [99, 99, 99, 104, 106, 111, 114]);
  assert.deepEqual(sizes("dyn", false), [145, 152, 160]);
  assert.deepEqual(sizes("dyn", true), [209, 216, 224]);
});

test("generics: two log lines cost 384 lines in the copies and 48 in the core", () => {
  assert.equal(logCost("generic", SITES), 384);
  assert.equal(logCost("core", SITES), 48);
  assert.equal(logCost("dyn", SITES), 192);
  assert.equal(total(compiled("generic", true, SITES)), 1364);
  assert.equal(total(compiled("core", true, SITES)), 732);
});

test("generics: the result appears once a design was priced, and reset clears it", () => {
  const s = play({ type: "log" }, { type: "all" }, { type: "design", design: "core" });
  assert.deepEqual(s.priced, ["generic", "core"]);
  assert.equal(play({ type: "log" }, { type: "site", site: "order" }).priced.length, 0);
  assert.equal(step(s, { type: "guess", guess: "1" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
