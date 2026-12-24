import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EVENTS, PEOPLE, count, goals, init, matrix, step,
  type Action, type PersonId, type Rule, type State,
} from "../src/playgrounds/security-access-control/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.requests[s.requests.length - 1];
const ask = (s: State, rule: Rule, who: PersonId, invoice: number) => last(run(s, { type: "rule", value: rule }, { type: "request", who, invoice }));
const errors = (s: State, rule: Rule) => { const m = matrix(s, rule); return [count(m, "leak"), count(m, "lockout")]; };

test("access: the matrix asks one question per person and invoice", () => {
  assert.equal(matrix(init()).length, PEOPLE.length * 3);
});

test("access: ben, a logged-in customer, reads Acme's invoice under a role check (the predict answer)", () => {
  const r = ask(init(), "role", "ben", 1042);
  assert.equal(r.allowed, true);
  assert.equal(r.should, false);
});

test("access: each rule starts out wrong in its own way, and relationships start out right", () => {
  const s = init();
  assert.deepEqual(errors(s, "login"), [10, 0]);
  assert.deepEqual(errors(s, "role"), [7, 0]);
  assert.deepEqual(errors(s, "attribute"), [0, 1]);
  assert.deepEqual(errors(s, "relationship"), [0, 0]);
});

test("access: attributes lock out the outside accountant, who shares no company with the invoice", () => {
  const r = ask(init(), "attribute", "dan", 1042);
  assert.equal(r.allowed, false);
  assert.equal(r.should, true);
});

test("access: a region copied into the session goes stale when cara moves", () => {
  const s = run(init(), { type: "event", event: "move" });
  assert.equal(ask(s, "attribute", "cara", 1042).allowed, true);
  assert.equal(ask(s, "attribute", "cara", 1042).should, false);
  assert.equal(ask(s, "attribute", "cara", 1044).allowed, false);
  assert.deepEqual(errors(s, "relationship"), [0, 0]);
  const fixed = run(s, { type: "fix", event: "move" });
  assert.equal(ask(fixed, "attribute", "cara", 1044).allowed, true);
  assert.equal(ask(fixed, "attribute", "cara", 1042).allowed, false);
});

test("access: relationships leak when a row is not removed, and lock out when one is not added", () => {
  const ended = run(init(), { type: "event", event: "contract" });
  assert.deepEqual(errors(ended, "relationship"), [1, 0]);
  assert.deepEqual(errors(ended, "attribute"), [0, 0]);
  assert.deepEqual(errors(run(ended, { type: "fix", event: "contract" }), "relationship"), [0, 0]);
  const imported = run(init(), { type: "event", event: "import" });
  assert.deepEqual(errors(imported, "relationship"), [0, 2]);
  assert.equal(ask(imported, "attribute", "ana", 1045).allowed, true);
});

test("access: an event happens once, and a fix does nothing before its event", () => {
  const s = init();
  for (const e of EVENTS) assert.equal(step(s, { type: "fix", event: e.id }), s);
  const t = step(s, { type: "event", event: "import" });
  assert.equal(step(t, { type: "event", event: "import" }), t);
  assert.equal(step(s, { type: "request", who: "ana", invoice: 1045 }), s);
});

test("access: the guided scenarios complete every goal", () => {
  const s = run(init(),
    { type: "rule", value: "role" }, { type: "request", who: "ben", invoice: 1042 },
    { type: "rule", value: "attribute" }, { type: "request", who: "dan", invoice: 1042 },
    { type: "event", event: "move" }, { type: "request", who: "cara", invoice: 1042 },
    { type: "rule", value: "relationship" }, { type: "event", event: "contract" }, { type: "request", who: "dan", invoice: 1042 },
    { type: "event", event: "import" }, { type: "fix", event: "contract" }, { type: "fix", event: "import" });
  assert.deepEqual(goals(s), { role: true, lockout: true, stale: true, row: true, clean: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
