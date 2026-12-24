import { test as t } from "node:test";
import assert from "node:assert/strict";
import {
  START, USERS, allowed, count, counterexamples, init, judge, mixed, refuses, step, text, twin, wrong,
  type Action, type Guard, type State,
} from "../src/playgrounds/math-for-cs-logic-and-proof-techniques/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const bools = [false, true];
const guards: Guard[] = [];
for (const a of bools) for (const b of bools) for (const c of bools) for (const o1 of ["&&", "||"] as const) for (const o2 of ["&&", "||"] as const) for (const whole of bools)
  guards.push({ terms: [{ v: "staff", neg: a }, { v: "mfa", neg: b }, { v: "suspended", neg: c }], ops: [o1, o2], whole });

t("logic: the guard evaluates exactly like the JavaScript it prints", () => {
  for (const g of guards) {
    const f = new Function("staff", "mfa", "suspended", `return ${text(g)}`);
    for (const u of USERS) assert.equal(refuses(g, u), f(u.staff, u.mfa, u.suspended), text(g));
  }
});

t("logic: the rule allows 1 of 8, and the starting guard is wrong for 6", () => {
  assert.equal(new Set(USERS.map((u) => JSON.stringify(u))).size, 8);
  assert.equal(USERS.filter(allowed).length, 1);
  assert.equal(text(START), "!staff && !mfa && suspended");
  assert.equal(USERS.filter((u) => refuses(START, u)).length, 1);
  assert.equal(count(START, "leak"), 6);
  assert.equal(count(START, "lockout"), 0);
});

t("logic: exactly two of the 64 guards are right, and they are De Morgan twins", () => {
  const right = guards.filter((g) => wrong(g) === 0);
  assert.deepEqual(right.map(text).sort(), ["!(staff && mfa && !suspended)", "!staff || !mfa || suspended"]);
  assert.equal(text(twin(right[0])), text(right[1]));
  for (const g of guards.filter((x) => !mixed(x))) for (const u of USERS) assert.equal(refuses(g, u), refuses(twin(g), u));
});

t("logic: a claim and its contrapositive agree for every guard; the converse need not", () => {
  for (const g of guards) assert.deepEqual(counterexamples("claim", g), counterexamples("contra", g));
  const fixed = guards.find((g) => text(g) === "!staff || !mfa || suspended")!;
  assert.equal(counterexamples("claim", fixed).length, 0);
  assert.equal(counterexamples("converse", fixed).length, 3);
});

t("logic: the guided path", () => {
  let s = play(init(), { type: "predict", value: "six" }, { type: "send", i: 1 });
  assert.equal(judge(s.guard, USERS[1]), "leak");
  assert.ok(s.done.one && s.disprovedIn === 1 && !s.revealed);
  s = play(s, { type: "all" });
  assert.ok(s.revealed && !s.done.fix);
  // swapping only the last joiner is not enough
  s = play(s, { type: "op", i: 1 });
  assert.equal(s.sent.length, 0);
  assert.equal(text(s.guard), "!staff && !mfa || suspended");
  assert.equal(count(s.guard, "leak"), 2);
  assert.equal(play(s, { type: "twin" }), s, "mixed joiners need parentheses");
  s = play(s, { type: "op", i: 0 }, { type: "all" });
  assert.ok(s.done.fix && !s.done.twin);
  s = play(s, { type: "twin" }, { type: "all" });
  assert.equal(text(s.guard), "!(staff && mfa && !suspended)");
  assert.ok(s.done.twin);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
