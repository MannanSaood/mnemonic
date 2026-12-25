import { test } from "node:test";
import assert from "node:assert/strict";
import { BAD, FIELDS, FIXES, check, init, step, switches, visit, type Action, type Fix, type State } from "../src/playgrounds/web-platform-forms-that-work/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const fill = (short = false): Action[] => FIELDS.map((f) => ({ type: "input", field: f.id, value: short && f.id === "postcode" ? "1011" : f.sample }));
const on = (...f: Fix[]) => new Set<Fix>(f);
const all = new Set(FIXES.map((f) => f.id));

test("forms: the invented details pass, and every wrong field is reported", () => {
  assert.deepEqual(check(run(init(), ...fill()).values), {});
  assert.deepEqual(Object.keys(check(BAD)), ["name", "email", "phone", "postcode"]);
});

test("forms: keyboard changes on a phone", () => {
  assert.equal(switches("Ada Moreno"), 0);
  assert.equal(switches("ada@post.example"), 2);
  assert.equal(switches("0301234567"), 1);
  const saved = visit("phone", on()).presses - visit("phone", on("types")).presses;
  assert.equal(saved, 4);
});

test("forms: each fix removes somebody's obstacle", () => {
  assert.equal(visit("keyboard", on()).done, false);
  assert.equal(visit("keyboard", on("form")).done, true);
  assert.equal(visit("reader", on("form")).done, false);
  assert.equal(visit("reader", on("errors")).done, true);
  assert.equal(visit("manager", on("autofill")).presses, 3);
  for (const p of ["phone", "keyboard", "reader", "manager"] as const) assert.deepEqual([visit(p, all).done, visit(p, all).stuck], [true, []]);
});

test("forms: a mistake is a try, and a sent form is kept with its number of fixes", () => {
  let s = run(init(), ...fill(true), { type: "key" }, { type: "send" });
  assert.deepEqual([s.sent, s.tries, Object.keys(s.errors)], [false, 1, ["postcode"]]);
  s = run(s, { type: "input", field: "postcode", value: "10115" }, { type: "key" }, { type: "send" });
  assert.deepEqual(s.runs, [{ fixes: 0, keys: 2, tries: 2 }]);
  s = run(s, { type: "all" }, ...fill(), { type: "send" });
  assert.deepEqual(s.runs.map((r) => r.fixes), [0, 5]);
});

test("forms: only the server stops a script", () => {
  let s = run(init(), { type: "all" }, { type: "script" });
  assert.equal(s.script, "refused");
  s = run(s, { type: "server" }, { type: "script" });
  assert.equal(s.script, "stored");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
