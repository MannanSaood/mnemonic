import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  BUDGET, CORRUPT, HONEST, cleanAccount, countDiff, deliver, findPair, findTwin, fooled, goals, hex, init, sha256, step, tag, tampered,
  type Action, type Bits, type Settings, type State,
} from "../src/playgrounds/security-hash-functions/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (p: Partial<Settings> = {}): Settings => ({ source: "mirror", bits: 256, account: "acct_9966", ...p });

test("hash: our SHA-256 agrees with node:crypto at every length around block edges", () => {
  for (let n = 0; n < 200; n++) {
    const t = "abcdefghij".repeat(20).slice(0, n);
    assert.equal(hex(sha256(t)), createHash("sha256").update(t).digest("hex"));
  }
});

test("hash: one flipped bit changes close to half the digest", () => {
  let flipped = 0;
  for (let i = 0; i < HONEST.length; i++) flipped += (HONEST.charCodeAt(i) ^ CORRUPT.charCodeAt(i)).toString(2).replace(/0/g, "").length;
  assert.equal(flipped, 1);
  const d = countDiff(sha256(HONEST), sha256(CORRUPT));
  assert.ok(d > 96 && d < 160, String(d));
});

test("hash: damage and a plain swap are caught whichever hash you trust", () => {
  for (const source of ["mirror", "pinned"] as const) for (const move of ["corrupt", "swap"] as const)
    assert.equal(deliver(set({ source }), move).installed, false);
  assert.equal(deliver(set(), "honest").installed, true);
});

test("hash: rewriting file and checksum fools the mirror's own checksum (the predict answer), not a pinned one", () => {
  assert.equal(fooled(deliver(set(), "swap-both")), true);
  assert.equal(deliver(set({ source: "pinned" }), "swap-both").installed, false);
});

test("hash: with 16 bits a matching bad file exists within the budget, and it really matches", () => {
  const s = findTwin("acct_9966", 16);
  assert.equal(s.found, true);
  assert.notEqual(s.bad, HONEST);
  assert.equal(tag(sha256(s.bad), 16), tag(sha256(HONEST), 16));
  assert.equal(fooled(deliver(set({ source: "pinned", bits: 16 }), "twin")), true);
});

test("hash: at 32 bits matching a fixed file fails, but preparing both files succeeds", () => {
  assert.equal(findTwin("acct_9966", 32).found, false);
  const p = findPair("acct_9966", 32);
  assert.equal(p.found, true);
  assert.ok(p.tries < BUDGET);
  assert.equal(tag(sha256(p.good), 32), tag(sha256(p.bad), 32));
  assert.notEqual(hex(sha256(p.good)), hex(sha256(p.bad)));
});

test("hash: a pair costs far fewer hashes at 24 bits than 2^24", () => {
  const p = findPair("acct_9966", 24);
  assert.equal(p.found, true);
  assert.ok(p.tries < 40_000, String(p.tries));
});

test("hash: the full digest beats every move once it is pinned", () => {
  for (const move of ["corrupt", "swap", "swap-both", "twin", "pair"] as const)
    assert.equal(deliver(set({ source: "pinned" }), move).installed, false);
});

test("hash: the reader's own account name is used, cleaned, and never equals the honest file by accident", () => {
  assert.equal(cleanAccount("ACCT 12!3"), "acct123");
  assert.ok(tampered("mine").includes("pay_to=mine"));
  assert.equal(deliver(set({ account: "acct_4410" }), "swap").altered, false);
});

test("hash: the guided scenarios complete every goal", () => {
  const s = run(init(),
    { type: "run", move: "swap-both" },
    { type: "source", value: "pinned" }, { type: "run", move: "swap-both" },
    { type: "bits", value: 32 as Bits }, { type: "run", move: "pair" },
    { type: "bits", value: 256 as Bits }, { type: "run", move: "pair" });
  assert.deepEqual(goals(s), { rewrite: true, pinned: true, pair: true, full: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
