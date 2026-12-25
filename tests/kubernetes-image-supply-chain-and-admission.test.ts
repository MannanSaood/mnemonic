import { test } from "node:test";
import assert from "node:assert/strict";
import { PODS, challengeDone, init, refusedBy, step, unnoticed, wrongIn, wrongOut, type On, type Rule } from "../src/playgrounds/kubernetes-image-supply-chain-and-admission/model.ts";

const rules = (...r: Rule[]): On => ({ scan: r.includes("scan"), digest: r.includes("digest"), signed: r.includes("signed"), vendor: r.includes("vendor"), rescan: r.includes("rescan") });
const pod = (id: string) => PODS.find((p) => p.id === id)!;

test("image supply chain: a scan does not ask for the origin", () => {
  assert.equal(refusedBy(pod("laptop"), rules("scan")), null);
  assert.equal(refusedBy(pod("moved"), rules("scan")), null);
  assert.equal(refusedBy(pod("old"), rules("scan")), "scan");
});

test("image supply chain: a digest stops the moved tag and not the laptop image", () => {
  assert.equal(refusedBy(pod("moved"), rules("digest")), "digest");
  assert.equal(refusedBy(pod("laptop"), rules("digest")), null);
});

test("image supply chain: the signature rule needs an exception for the vendor", () => {
  assert.equal(wrongOut(rules("signed")), 1);
  assert.equal(wrongOut(rules("signed", "vendor")), 0);
  assert.equal(refusedBy(pod("laptop"), rules("signed", "vendor")), "signed");
});

test("image supply chain: no rule at the door sees next week's flaw", () => {
  const door = rules("scan", "digest", "signed", "vendor");
  assert.equal(wrongIn(door), 0);
  assert.equal(unnoticed(door), 1);
  assert.equal(unnoticed({ ...door, rescan: true }), 0);
});

test("image supply chain: challenges and reset", () => {
  let s = step(step(init(), { type: "predict", value: "yes" }), { type: "send" });
  for (const rule of ["signed", "vendor"] as const) s = step(s, { type: "toggle", rule });
  assert.ok(challengeDone(s, "door") && !challengeDone(s, "week"));
  s = step(s, { type: "toggle", rule: "rescan" });
  assert.ok(challengeDone(s, "week"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
