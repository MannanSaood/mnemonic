import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IMPOSSIBLE, RUNS, START, answers, clash, init, jobs, plan, readBack, scale, step, summary, trial, verdict, waysThatHold,
  type Action, type Setting, type State,
} from "../src/playgrounds/algorithms-np-completeness-and-reductions/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const pick = (rule: number, flag: number): Action => ({ type: "pick", job: (rule - 1) * 3 + flag });
const ALL = { flag: true, rule: true };

test("np: one pick per rule reads back as flag settings that keep every rule", () => {
  const s = run(init(), { type: "predict", value: "rules" }, pick(1, 1), pick(2, 0), pick(3, 1), pick(4, 0));
  assert.equal(s.picks.length, 4);
  assert.deepEqual(readBack(s.rules, s.picks), ["off", "on", "any"]);
  assert.ok(s.revealed);
  assert.match(verdict(s), /4 jobs for 4 rules, so it says yes\. \d of the 8 ways .* Same answer/);
  assert.match(summary(s), /You turned 1 rule set into jobs/);
});

test("np: a first pick can lead to a dead end, and the clash is explained", () => {
  const s = run(init(), pick(1, 0), pick(2, 0));
  assert.equal(s.picks.length, 1);
  assert.match(s.note, /cart off clashes: rule 1 needs cart on/);
  assert.match(run(s, pick(1, 1)).note, /rule 1 already has a pick/);
  assert.equal(run(s, pick(1, 0)).picks.length, 0);
});

test("np: rules that cannot all hold leave the planner one job short", () => {
  assert.equal(waysThatHold(IMPOSSIBLE), 0);
  const s = run(init(), { type: "load", which: "impossible" }, { type: "ask" });
  assert.equal(s.picks.length, 3);
  assert.match(verdict(s), /says no\. None of the 8 ways .* Same answer/);
});

test("np: leaving out a clash makes the planner say yes to impossible rules", () => {
  for (const part of ["flag", "rule"] as const) {
    const s = run(init(), { type: "load", which: "impossible" }, { type: "tie", part }, { type: "ask" });
    assert.ok(s.picks.length >= 4, part);
    assert.match(verdict(s), /says yes\. None of the 8 ways .* broken/);
    assert.match(summary(s), /1 of 1 answers was wrong/);
    if (part === "flag") assert.ok(readBack(s.rules, s.picks).includes("both"));
  }
});

test("np: for every set of up to 4 rules, both questions have the same answer", () => {
  const all: Setting[][] = [];
  for (let n = 0; n < 27; n++) all.push([0, 1, 2].map((f) => ((Math.floor(n / 3 ** f) % 3) - 1) as Setting));
  for (let a = 0; a < 27; a++) for (let b = a; b < 27; b++) for (let c = b; c < 27; c++) for (let d = c; d < 27; d++) {
    const x = answers([all[a], all[b], all[c], all[d]], ALL);
    assert.equal(x.planner, x.real);
  }
});

test("np: random trials are right with the full translation and wrong without a part", () => {
  assert.equal(trial(ALL, 11).wrong, 0);
  assert.ok(trial({ flag: false, rule: true }, 11).wrong > 0);
  assert.ok(trial({ flag: true, rule: false }, 11).wrong > 0);
  const s = run(init(), { type: "random" });
  assert.equal(s.compared, RUNS);
  assert.match(summary(s), /1,000 rule sets into jobs/);
});

test("np: the planner never returns a clash", () => {
  for (const r of [START, IMPOSSIBLE]) {
    const p = plan(r, ALL);
    assert.ok(p.every((a) => jobs(r).includes(a) && p.every((b) => !clash(r, ALL, a, b))));
  }
});

test("np: the translation grows slowly and the settings double", () => {
  assert.deepEqual(scale(3), { rules: 12, jobs: 36, pairs: 630, ways: 8 });
  assert.equal(scale(60).pairs, 258840);
  assert.equal(scale(60).ways, 2 ** 60);
  assert.match(summary(run(init(), { type: "ask" }, { type: "flags", n: 60 })), /258,840 pairs .* about 1\.2 × 10\^18 ways/);
});

test("np: editing a rule clears the picks, and reset starts over", () => {
  const s = run(init(), pick(1, 1), { type: "edit", rule: 1, flag: 2 });
  assert.deepEqual(s.picks, []);
  assert.deepEqual(s.rules[1], [-1, -1, 1]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
