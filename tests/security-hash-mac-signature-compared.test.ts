import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  HONEST, PARTIES, TOOLS, check, cleanAmount, goals, hmac, holds, honestSeal, init, known, statement, step, suspects,
  type Action, type State,
} from "../src/playgrounds/security-hash-mac-signature-compared/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.tries[s.tries.length - 1];
const everyone: Action[] = [{ type: "checker", who: "merchant" }, { type: "checker", who: "auditor" }];

test("seal: the HMAC equals Node's", () => {
  for (const [k, t] of [["key", "The quick brown fox"], ["k".repeat(64), statement(HONEST)], ["", ""]] as const)
    assert.equal(hmac(k, t), createHmac("sha256", k).update(t).digest("hex"));
});

test("seal: honest seals pass and do not fit another amount, for every tool", () => {
  for (const tool of TOOLS) for (const paid of [1, HONEST, 9200, 999_999]) {
    const seal = honestSeal(tool, statement(paid));
    assert.equal(check(tool, statement(paid), seal), true);
    assert.equal(check(tool, statement(paid + 1), seal), false);
  }
});

test("seal: anybody forges a hash", () => {
  const s = init();
  assert.deepEqual(suspects(s), PARTIES);
  assert.equal(last(step(s, { type: "forge", by: "relay" })).ok, true);
});

test("seal: with a shared key, exactly those who can check can forge (the predict answer)", () => {
  let s = run(init(), { type: "tool", tool: "mac" });
  assert.deepEqual(suspects(s), ["accounting", "payouts"]);
  assert.equal(last(step(s, { type: "forge", by: "relay" })).ok, false);
  assert.equal(last(step(s, { type: "forge", by: "merchant" })).ok, false);
  s = run(s, { type: "checker", who: "merchant" });
  assert.deepEqual(suspects(s), ["merchant", "accounting", "payouts"]);
  assert.equal(last(step(s, { type: "forge", by: "merchant" })).ok, true);
  assert.equal(suspects(step(s, { type: "checker", who: "auditor" })).length, 4);
});

test("seal: with a key pair, only the payout service can, whoever checks and whatever the amount", () => {
  for (const paid of [1, 77, 1200, 9200, 500_000]) {
    const s = run(init(), { type: "tool", tool: "sig" }, { type: "paid", paid });
    assert.deepEqual(suspects(s), ["payouts"]);
    assert.deepEqual(suspects(run(s, ...everyone)), ["payouts"]);
  }
  assert.equal(holds("merchant", "sig", { merchant: true, auditor: false }), "public");
});

test("seal: a result belongs to the setup it was made in", () => {
  const s = run(init(), { type: "tool", tool: "mac" }, { type: "forge", by: "merchant" });
  assert.equal(known(s, "merchant")!.ok, false);
  assert.equal(known(step(s, { type: "checker", who: "merchant" }), "merchant"), undefined);
});

test("seal: amounts are cleaned", () => {
  assert.equal(cleanAmount(NaN), 1);
  assert.equal(cleanAmount(-5), 1);
  assert.equal(cleanAmount(1e9), 999_999);
  assert.equal(cleanAmount(12.4), 12);
});

test("seal: the guided scenarios complete every goal", () => {
  const s = run(init(),
    { type: "forge", by: "relay" }, { type: "tool", tool: "mac" }, { type: "forge", by: "relay" },
    { type: "checker", who: "merchant" }, { type: "forge", by: "merchant" },
    { type: "tool", tool: "sig" }, { type: "checker", who: "auditor" },
    { type: "forge", by: "relay" }, { type: "forge", by: "merchant" }, { type: "forge", by: "auditor" }, { type: "forge", by: "accounting" });
  assert.deepEqual(goals(s), { hash: true, stopped: true, merchant: true, alone: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
