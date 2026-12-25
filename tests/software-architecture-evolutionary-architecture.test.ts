import { test } from "node:test";
import assert from "node:assert/strict";
import { REQUESTS, breakEven, challengeDone, done, imports, init, plans, step, violations, type Action, type State } from "../src/playgrounds/software-architecture-evolutionary-architecture/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("boundary: the rule allows the front door and code inside billing, and nothing else", () => {
  assert.equal(violations([{ file: "mail/a.ts", from: "billing" }, { file: "billing/tax.ts", from: "billing/db" }]).length, 0);
  assert.equal(violations([{ file: "mail/a.ts", from: "billing/db" }]).length, 1);
});

test("boundary: shortcuts are cheapest without a split and dearest with one", () => {
  assert.deepEqual(plans(false), { quick: 9, guarded: 23, service: 100 });
  assert.deepEqual(plans(true), { quick: 113, guarded: 47, service: 100 });
  assert.equal(REQUESTS.reduce((n, r) => n + r.proper - r.quick, 0), 13);
  assert.equal(breakEven(), 14 / 80);
});

test("boundary: with the check in CI a shortcut does not get in", () => {
  const s = run(init(), { type: "check" }, { type: "do", way: "quick" });
  assert.equal(s.ways.length, 0);
  assert.deepEqual(s.blocked, { file: "account/page.ts", from: "billing/db" });
  assert.equal(run(s, { type: "rest", way: "proper" }).ways.length, REQUESTS.length);
});

test("boundary: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "less" }, { type: "rest", way: "quick" });
  assert.ok(done(s) && !s.revealed);
  s = run(s, { type: "split", split: true });
  assert.ok(s.revealed && challengeDone(s, "quick"));
  s = run(s, { type: "split", split: false });
  assert.ok(challengeDone(s, "never"));
  s = run(s, { type: "again" }, { type: "check" }, { type: "rest", way: "proper" }, { type: "split", split: true });
  assert.ok(challengeDone(s, "clean"));
  assert.equal(violations(imports(s)).length, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
