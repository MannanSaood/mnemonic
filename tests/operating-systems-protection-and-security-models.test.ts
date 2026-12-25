import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TARGETS, THINGS, WHO, answer, ask, damaged, init, mayWrite, sawTrick, step, wasRead,
  type Action, type State, type Target,
} from "../src/playgrounds/operating-systems-protection-and-security-models/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const asks: Action[] = TARGETS.map((target: Target) => ({ type: "ask", target }));

test("with a name, render's right decides and the usage log is overwritten", () => {
  const a = ask("name", "usage");
  assert.equal(a.checked, "render");
  assert.equal(a.result, "damaged");
  assert.equal(ask("name", "payroll").result, "refused");
});

test("with a handle, Ana's own right decides", () => {
  for (const t of TARGETS) {
    const a = ask("handle", t);
    assert.equal(a.checked, "ana");
    assert.equal(a.result, mayWrite("ana", t) ? "saved" : "refused");
  }
});

test("the honest request works both ways", () => {
  assert.equal(ask("name", "q3").result, "saved");
  assert.equal(ask("handle", "q3").result, "saved");
});

test("all four requests: two are damaged by name, none by handle", () => {
  const s = run(init(), ...asks, { type: "way", way: "handle" }, ...asks);
  assert.equal(damaged(s, "name"), 2);
  assert.equal(damaged(s, "handle"), 0);
  assert.equal(sawTrick(s), true);
  assert.equal(sawTrick(run(init(), { type: "way", way: "handle" }, ...asks)), false);
});

test("lists answer who in one look, key rings answer what in one look", () => {
  assert.equal(answer("lists", { kind: "who", thing: "payroll" }).looked, 1);
  assert.equal(answer("keys", { kind: "who", thing: "payroll" }).looked, WHO.length);
  assert.equal(answer("keys", { kind: "what", who: "render" }).looked, 1);
  assert.equal(answer("lists", { kind: "what", who: "render" }).looked, THINGS.length);
});

test("both stores hold the same facts", () => {
  for (const thing of THINGS) assert.deepEqual(answer("lists", { kind: "who", thing }).found, answer("keys", { kind: "who", thing }).found);
  assert.deepEqual(answer("lists", { kind: "who", thing: "payroll" }).found, ["raj", "payrolljob"]);
});

test("the cells read are one column, one row, or all of them", () => {
  const count = (a: ReturnType<typeof answer>) => WHO.flatMap((w) => THINGS.filter((t) => wasRead(a, w, t))).length;
  assert.equal(count(answer("lists", { kind: "who", thing: "q3" })), 4);
  assert.equal(count(answer("keys", { kind: "what", who: "ana" })), 5);
  assert.equal(count(answer("keys", { kind: "who", thing: "q3" })), 20);
});

test("switching the storage asks the same question again", () => {
  const s = run(init(), { type: "question", q: { kind: "who", thing: "usage" } }, { type: "store", store: "keys" });
  assert.deepEqual(s.costs, { "lists-who": 1, "keys-who": 4 });
  assert.deepEqual(run(s, { type: "reset" }), init());
});
