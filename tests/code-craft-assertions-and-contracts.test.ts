import { test } from "node:test";
import assert from "node:assert/strict";
import { BUGS, COLLECTED, PAYOUTS, SLOTS, badAccount, init, job, run, step, wrongBy, type Action, type Bug, type State } from "../src/playgrounds/code-craft-assertions-and-contracts/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const LOUD: Bug[] = ["A", "B", "C", "D"];

test("assertions: the correct job accounts for every cent after every step", () => {
  assert.equal(COLLECTED, 11550);
  assert.deepEqual(job(null).accounted, [COLLECTED, COLLECTED, COLLECTED, COLLECTED]);
  assert.deepEqual(job(null).payouts, { "Lamp Studio": 5850, "Paper & Ink": 1791, "North Books": 2700 });
  assert.equal(wrongBy(job(null).payouts), 0);
});

test("assertions: each loud bug breaks the rule exactly from its own step on", () => {
  for (const b of LOUD) assert.deepEqual(job(b).accounted.map((a) => a === COLLECTED), SLOTS.map((k) => k < BUGS[b].step), b);
});

test("assertions: none means wrong money is sent and every step is a suspect", () => {
  for (const b of LOUD) {
    const r = run(b, [], false);
    assert.equal(r.stopped, null);
    assert.ok(r.sentWrong > 0, b);
    assert.deepEqual(r.suspects, [1, 2, 3, 4]);
  }
});

test("assertions: one at the end saves the money and narrows nothing", () => {
  const s = go(init(), { type: "assert", slot: 4 }, { type: "run" });
  assert.equal(s.last!.stopped, 4);
  assert.equal(s.last!.sentWrong, 0);
  assert.deepEqual(s.last!.suspects, [1, 2, 3, 4]);
});

test("assertions: one after every step names the step", () => {
  for (const b of LOUD) {
    const r = run(b, SLOTS, false);
    assert.equal(r.stopped, BUGS[b].step);
    assert.deepEqual(r.suspects, [BUGS[b].step]);
  }
});

test("assertions: a passing check clears the steps before it", () => {
  assert.deepEqual(run("C", [2, 4], false).suspects, [3, 4]);
  assert.deepEqual(run("B", [2, 4], false).suspects, [1, 2]);
  assert.deepEqual(run("D", [2], false).suspects, [3, 4]);
});

test("assertions: the wrong rate balances, so no assertion of this rule sees it", () => {
  const r = run("E", SLOTS, false);
  assert.equal(r.stopped, null);
  assert.ok(r.sentWrong > 0);
  assert.deepEqual(r.suspects, [1, 2, 3, 4]);
});

test("assertions: a build without them behaves as if there were none", () => {
  for (const b of LOUD) {
    const off = run(b, SLOTS, true), none = run(b, [], false);
    assert.deepEqual([off.stopped, off.sentWrong, off.suspects], [none.stopped, none.sentWrong, none.suspects]);
  }
});

test("assertions: a bad account number stops everybody when asserted, one seller when handled", () => {
  assert.equal(PAYOUTS, 3);
  assert.deepEqual(badAccount("assert", false), { answer: "assert", stripped: false, paid: 0, waiting: 3, bad: 0 });
  assert.equal(badAccount("assert", true).bad, 1);
  for (const stripped of [false, true]) assert.deepEqual([badAccount("handle", stripped).paid, badAccount("handle", stripped).waiting], [2, 1]);
});

test("assertions: changing the setup clears the result, and reset starts over", () => {
  const s = go(init(), { type: "bug", bug: "C" }, { type: "assert", slot: 3 }, { type: "assert", slot: 1 }, { type: "run" });
  assert.deepEqual(s.asserts, [1, 3]);
  assert.deepEqual(s.last!.suspects, [2, 3]);
  assert.equal(go(s, { type: "assert", slot: 1 }).last, null);
  assert.equal(go(s, { type: "strip" }).last, null);
  assert.deepEqual(go(s, { type: "account", answer: "assert" }, { type: "reset" }), init());
});
