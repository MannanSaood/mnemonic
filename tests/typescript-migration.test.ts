import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CALLS, EMPTY, LEAVES_FIRST, MODS, ROOT_FIRST, challengeDone, checked, compiles, convert, convertAll, finished, hidden, implicitAny, init, step,
  type Action, type State,
} from "../src/playgrounds/typescript-migration/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("migration: renaming every file checks no call, and noImplicitAny shows it", () => {
  let s = run(init(), { type: "rename" });
  assert.ok(s.revealed);
  assert.equal(checked(s.run), 0);
  assert.ok(compiles(s));
  s = run(s, { type: "strict" });
  assert.equal(implicitAny(s).length, MODS.length);
  assert.ok(challengeDone(s, "empty"));
});

test("migration: leaves first opens each file once, root first opens three again", () => {
  assert.equal(convertAll(LEAVES_FIRST).opened, 7);
  assert.equal(convertAll(ROOT_FIRST).opened, 10);
  for (const order of [LEAVES_FIRST, ROOT_FIRST]) assert.equal(checked(convertAll(order)), CALLS.length);
});

test("migration: a typed file that imports an untyped one keeps its mistake unseen", () => {
  const r = convert(EMPTY, "invoice");
  assert.equal(checked(r), 0);
  assert.equal(hidden(r).length, 1);
  const next = convert(r, "tax");
  assert.deepEqual(next.steps[1].found.map((f) => [f.call.from, f.again]), [["invoice", true]]);
  assert.equal(next.opened, 3);
});

test("migration: LEAVES_FIRST never converts a file before one it imports", () => {
  for (const c of CALLS) assert.ok(LEAVES_FIRST.indexOf(c.to) < LEAVES_FIRST.indexOf(c.from));
});

test("migration: the challenges can all be met", () => {
  let s = run(init(), ...ROOT_FIRST.map((mod): Action => ({ type: "convert", mod })));
  assert.ok(finished(s) && challengeDone(s, "reopen") && !challengeDone(s, "perfect"));
  s = run(s, { type: "again" }, ...LEAVES_FIRST.map((mod): Action => ({ type: "convert", mod })), { type: "strict" });
  assert.ok(challengeDone(s, "perfect") && compiles(s));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
