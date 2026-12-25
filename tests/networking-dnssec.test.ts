import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, chain, init, moved, step, verdict, type Action, type State } from "../src/playgrounds/networking-dnssec/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());
const wait: Action = { type: "wait" }, sw: Action = { type: "switch" };

test("dnssec: a signed zone stops a forged answer only where somebody checks", () => {
  assert.equal(verdict(init()), "secure");
  const s = run({ type: "forge" });
  assert.equal(answer(s, true), "servfail");
  assert.equal(answer(s, false), "forged");
  assert.equal(chain(s).at(-1)!.ok, false);
});

test("dnssec: switching the provider alone cuts off those who check", () => {
  const s = run({ type: "predict", value: "all" }, sw);
  assert.equal(s.revealed, true);
  assert.equal(answer(s, true), "servfail");
  assert.equal(answer(s, false), "real");
});

test("dnssec: an expired signature does the same", () => {
  assert.equal(answer(run({ type: "expire" }), true), "servfail");
});

test("dnssec: without a fingerprint nothing is checked", () => {
  const s = run({ type: "ds", key: "old" }, wait, { type: "forge" });
  assert.equal(verdict(s), "insecure");
  assert.equal(answer(s, true), "forged");
});

test("dnssec: new fingerprint first, wait, switch, remove the old one: no bad day", () => {
  const s = run({ type: "ds", key: "new" }, wait, sw, { type: "ds", key: "old" }, wait);
  assert.equal(moved(s), true);
  assert.equal(s.badDays, 0);
  assert.equal(s.day, 2);
});

test("dnssec: without the wait resolvers still hold the old fingerprint", () => {
  const s = run({ type: "ds", key: "new" }, sw, { type: "ds", key: "old" }, wait);
  assert.equal(moved(s), true);
  assert.equal(s.badDays, 1);
});

test("dnssec: going unsigned in between is safe too", () => {
  const s = run({ type: "ds", key: "old" }, wait, sw, { type: "ds", key: "new" }, wait);
  assert.equal(moved(s), true);
  assert.equal(s.badDays, 0);
});
