import { test } from "node:test";
import assert from "node:assert/strict";
import { RULES, challengeDone, clean, init, play, step, type Action, type State } from "../src/playgrounds/system-design-replicated-kv-quorums/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("split: with the line up, every rule gives the same clean day", () => {
  for (const cart of RULES) for (const voucher of RULES) {
    const r = play({ cart, voucher }, false);
    assert.ok(clean(r));
    assert.deepEqual(r.carts.Anna, ["lamp", "chair", "rug"]);
    assert.equal(r.lines.filter((l) => l.outcome === "used").length, 2);
  }
});

test("split: no pair of rules gets through the hour without damage", () => {
  for (const cart of RULES) for (const voucher of RULES) assert.ok(!clean(play({ cart, voucher }, true)));
});

test("split: a majority rule refuses everyone in Madrid and breaks nothing", () => {
  const r = play({ cart: "majority", voucher: "majority" }, true);
  assert.deepEqual([r.refused, r.lost.length, r.twice], [5, 0, 0]);
});

test("split: joining keeps both sides of a cart, newest-wins drops one", () => {
  assert.deepEqual(play({ cart: "merge", voucher: "majority" }, true).carts.Anna, ["lamp", "rug", "chair"]);
  assert.deepEqual(play({ cart: "last", voucher: "majority" }, true).lost, ["Anna's chair"]);
});

test("split: accepting vouchers pays one twice, whatever happens afterwards", () => {
  for (const voucher of ["merge", "last"] as const) assert.equal(play({ cart: "merge", voucher }, true).twice, 1);
});

test("split: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "accept" }, { type: "cut" });
  assert.ok(s.revealed && !challengeDone(s, "best"));
  s = run(s, { type: "rule", kind: "cart", rule: "last" }, { type: "rule", kind: "voucher", rule: "merge" });
  assert.ok(challengeDone(s, "lost") && challengeDone(s, "twice"));
  s = run(s, { type: "rule", kind: "cart", rule: "merge" }, { type: "rule", kind: "voucher", rule: "majority" });
  assert.ok(challengeDone(s, "best"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
