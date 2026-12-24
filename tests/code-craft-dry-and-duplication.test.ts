import { test } from "node:test";
import assert from "node:assert/strict";
import { REQUESTS, broken, code, complete, init, probes, step, total, type Design, type Pair, type State } from "../src/playgrounds/code-craft-dry-and-duplication/model.ts";

/** Apply every request to a pair, repairing whatever breaks. */
function play(s: State, pair: Pair): State {
  for (let i = 0; i < REQUESTS[pair].length; i++) {
    s = step(s, { type: "apply", pair });
    for (const design of ["apart", "merged"] as Design[]) s = step(s, { type: "repair", pair, design });
  }
  return s;
}

test("duplication: everything is correct before any request", () => {
  const s = init();
  for (const p of ["fees", "vat"] as Pair[]) for (const d of ["apart", "merged"] as Design[]) assert.equal(broken(p, s.lanes[p], d), false);
});

test("duplication: one support request breaks payouts only in the merged fees", () => {
  const s = step(init(), { type: "apply", pair: "fees" });
  assert.equal(broken("fees", s.lanes.fees, "apart"), false);
  const bad = probes("fees", s.lanes.fees, "merged").filter((p) => !p.ok);
  assert.deepEqual(bad.map((b) => [b.label, b.want, b.got]), [["payout of 8.00", 25, 0]]);
});

test("duplication: every fee request breaks the merged version, and never the separate one", () => {
  const { apart, merged } = play(init(), "fees").lanes.fees;
  assert.deepEqual([apart.edits, apart.breaks], [3, 0]);
  assert.deepEqual([merged.edits, merged.breaks], [12, 3]);
  assert.deepEqual(merged.params, ["waiveUnder", "min", "max"]);
});

test("duplication: every VAT request breaks the two copies, and never the merged one", () => {
  const s = step(init(), { type: "apply", pair: "vat" });
  assert.ok(probes("vat", s.lanes.vat, "apart").filter((p) => !p.ok).every((p) => p.fn === 1), "the invoice is stale");
  const { apart, merged } = play(init(), "vat").lanes.vat;
  assert.deepEqual([apart.edits, apart.breaks], [6, 3]);
  assert.deepEqual([merged.edits, merged.breaks], [3, 0]);
});

test("duplication: a broken version blocks the next request until it is repaired", () => {
  const s = step(init(), { type: "apply", pair: "fees" });
  assert.equal(step(s, { type: "apply", pair: "fees" }), s);
  assert.equal(step(s, { type: "repair", pair: "fees", design: "apart" }), s, "nothing to repair there");
  const fixed = step(s, { type: "repair", pair: "fees", design: "merged" });
  assert.equal(broken("fees", fixed.lanes.fees, "merged"), false);
  assert.equal(step(fixed, { type: "apply", pair: "fees" }).lanes.fees.done, 2);
});

test("duplication: the best pick is fees apart and VAT merged", () => {
  const s = play(play(init(), "fees"), "vat");
  assert.ok(complete("fees", s.lanes.fees) && complete("vat", s.lanes.vat));
  assert.deepEqual(total(s, { fees: "apart", vat: "merged" }), { edits: 6, breaks: 0 });
  assert.deepEqual(total(s, { fees: "merged", vat: "merged" }), { edits: 15, breaks: 3 });
  assert.deepEqual(total(s, { fees: "apart", vat: "apart" }), { edits: 9, breaks: 3 });
  assert.deepEqual(total(s, { fees: "merged", vat: "apart" }), { edits: 18, breaks: 6 });
});

test("duplication: the code on screen follows the rules", () => {
  const text = (s: State, p: Pair, d: Design) => code(p, s.lanes[p], d).map((c) => c.text).join("\n");
  const s0 = init();
  assert.ok(code("fees", s0.lanes.fees, "merged").every((c) => !c.changed));
  const s = play(play(s0, "fees"), "vat");
  assert.match(text(s, "fees", "merged"), /fee\(cents, waiveUnder, min, max\)/);
  assert.match(text(s, "fees", "merged"), /refundFee = \(cents\) => fee\(cents, 1000, 25, 300\)/);
  assert.match(text(s, "fees", "merged"), /payoutFee = \(cents\) => fee\(cents, 0, 40, 500\)/);
  assert.match(text(s, "fees", "apart"), /clamp\(round\(cents \/ 100\), 40, 500\)/);
  assert.match(text(s, "vat", "apart"), /floor\(item\.net \* 0\.21\)/);
  assert.equal(text(s, "vat", "merged").match(/21/g)!.length, 1, "the rate is written once");
});

test("duplication: reset returns to the start", () => {
  assert.deepEqual(step(play(init(), "fees"), { type: "reset" }), init());
});
