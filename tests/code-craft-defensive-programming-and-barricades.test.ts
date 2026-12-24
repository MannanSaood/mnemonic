import { test } from "node:test";
import assert from "node:assert/strict";
import { RULE_IDS, START, doorsOf, init, send, step, tally, type Action, type Checks, type FnId, type State } from "../src/playgrounds/code-craft-defensive-programming-and-barricades/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const sent = (s: State) => { const r = step(s, { type: "send" }); return tally(r, r.sent!); };

test("barricades: six spread checks cover every rule somewhere and still leak", () => {
  for (const r of RULE_IDS) assert.ok(Object.values(START).some((list) => list.includes(r)), r);
  const t = sent(init());
  assert.deepEqual(t, { checks: 6, clean: 6, half: 1, leaked: 2 });
});

test("barricades: the queue replay skips createRefund, so amount and order id leak there", () => {
  assert.equal(send(init(), "replay", "amount").outcome, "leaked");
  assert.equal(send(init(), "replay", "order").outcome, "leaked");
  assert.equal(send(init(), "replay", "currency").outcome, "clean");
});

test("barricades: a CSV row with a bad currency is stopped after the customer was emailed", () => {
  const r = send(init(), "csv", "currency");
  assert.equal(r.outcome, "half");
  assert.equal(r.at, "postLedger");
  assert.deepEqual(r.did, ["emails the customer"]);
});

test("barricades: three checks at the barricade stop everything, with or without a fourth door", () => {
  const s = run(init(), { type: "mode", mode: "barricade" });
  assert.deepEqual(sent(s), { checks: 3, clean: 9, half: 0, leaked: 0 });
  assert.deepEqual(sent(step(s, { type: "support" })), { checks: 3, clean: 12, half: 0, leaked: 0 });
});

test("barricades: spread checks can close three doors, and the fourth opens three new leaks", () => {
  const closed = run(init(), { type: "check", fn: "create", rule: "currency" }, { type: "check", fn: "ledger", rule: "amount" }, { type: "check", fn: "ledger", rule: "order" });
  assert.deepEqual(sent(closed), { checks: 9, clean: 9, half: 0, leaked: 0 });
  assert.equal(sent(step(closed, { type: "support" })).leaked, 3);
});

test("barricades: no spread layout of fewer than six checks closes all three doors", () => {
  const fns: FnId[] = ["api", "csv", "replay", "create", "ledger"];
  let min = Infinity;
  for (let m = 0; m < 1 << 15; m++) {
    const checks: Checks = {};
    let count = 0;
    fns.forEach((f, i) => { checks[f] = RULE_IDS.filter((_, j) => (m >> (i * 3 + j)) & 1); count += checks[f]!.length; });
    if (count >= min) continue;
    if (doorsOf({ support: false }).every((d) => RULE_IDS.every((r) => send({ mode: "scattered", checks, parse: [] }, d, r).outcome === "clean"))) min = count;
  }
  assert.equal(min, 6);
});

test("barricades: a rule missing from the barricade leaks at every door", () => {
  const s = run(init(), { type: "mode", mode: "barricade" }, { type: "parse", rule: "amount" });
  assert.deepEqual(sent(s), { checks: 2, clean: 6, half: 0, leaked: 3 });
});

test("barricades: any change clears the last run, and reset restores the start", () => {
  let s = step(init(), { type: "send" });
  assert.equal(s.sent!.length, 9);
  assert.equal(s.seen.scattered!.leaked, 2);
  s = step(s, { type: "check", fn: "replay", rule: "amount" });
  assert.equal(s.sent, null);
  assert.deepEqual(s.checks.replay, ["amount"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
