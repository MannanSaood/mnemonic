import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, RECORDS, done, evidence, init, isWritten, rightFix, step, totals, type Action, type State } from "../src/playgrounds/kubernetes-life-of-a-kubectl-apply/model.ts";

const act = (s: State, ...as: Action[]) => as.reduce(step, s);
const solve = (s: State) => act(s, { type: "name", row: CASES[s.index].at }, { type: "fix", fix: rightFix(CASES[s.index]) });
const goto = (id: string) => {
  let s = init();
  while (CASES[s.index].id !== id) s = act(solve(s), { type: "next" });
  return s;
};

test("records are written in order: everything before the break is there, nothing after it is", () => {
  for (const c of CASES) {
    const s = goto(c.id);
    RECORDS.forEach((_, i) => assert.equal(isWritten(s, i), i < c.at, `${c.id} row ${i}`));
  }
});

test("scenario: opening the middle record first solves the image case in fewer looks than reading down", () => {
  let s = act(init(), { type: "look", row: 3 });
  assert.equal(evidence(s, 3), "Every pod has a node.");
  s = act(s, { type: "look", row: 4 });
  assert.match(evidence(s, 4), /ImagePullBackOff/);
  s = act(s, { type: "name", row: 4 }, { type: "fix", fix: "message" });
  assert.deepEqual(totals(s), { cases: 1, looks: 2, fromTop: 5, wrong: 0 });
  assert.ok(isWritten(s, 6), "the chain finishes after the fix");
});

test("naming a later missing record, or a written one, says which way to go", () => {
  const late = act(init(), { type: "name", row: 6 });
  assert.match(late.note!.text, /earlier/);
  const early = act(init(), { type: "name", row: 1 });
  assert.match(early.note!.text, /further down/);
  assert.equal(early.wrong, 1);
  assert.equal(early.phase, "find");
});

test("scenario: the same missing node name with and without a message needs different fixes", () => {
  const dead = act(goto("scheduler"), { type: "name", row: 3 });
  assert.match(evidence(dead, 3), /No event/);
  assert.equal(act(dead, { type: "fix", fix: "message" }).phase, "fix");
  assert.equal(act(dead, { type: "fix", fix: "component" }).phase, "fixed");
  const full = act(goto("room"), { type: "name", row: 3 });
  assert.match(evidence(full, 3), /0\/5 nodes are available/);
  assert.equal(act(full, { type: "fix", fix: "component" }).phase, "fix");
  assert.equal(act(full, { type: "fix", fix: "message" }).phase, "fixed");
});

test("scenario: with a full quota there are no pods, and the reason is on the ReplicaSet", () => {
  const s = goto("quota");
  assert.match(evidence(s, 2), /exceeded quota/);
  assert.match(evidence(s, 3), /none/);
});

test("all cases can be solved, repeated looks are free, and reset starts over", () => {
  let s = act(init(), { type: "look", row: 0 }, { type: "look", row: 0 });
  assert.equal(s.looked.length, 1);
  s = goto(CASES[CASES.length - 1].id);
  s = solve(s);
  assert.ok(done(s));
  assert.equal(act(s, { type: "next" }), s);
  assert.deepEqual(act(s, { type: "reset" }), init());
});
