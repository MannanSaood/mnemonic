import { test } from "node:test";
import assert from "node:assert/strict";
import { DB_LIMIT, SERVER_LIMIT, challengeDone, healthy, init, report, settled, step, type Action, type Policy, type State } from "../src/playgrounds/distributed-systems-load-balancing-and-caching/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (p: Policy, size = 100) => { const x = settled(p, size); return report(x.cluster, x.slices); };

test("caches: sent in turn, the caches share products and the database is overloaded", () => {
  const r = at("any");
  assert.ok(r.db > DB_LIMIT && r.failed > 0);
  assert.ok(r.distinct < 500);
  assert.equal(r.busiest, 1250);
});

test("caches: sent by product, the database gets about a third and one server too much", () => {
  const any = at("any"), product = at("product");
  assert.ok(product.db / any.db > 0.28 && product.db / any.db < 0.38);
  assert.equal(product.distinct, 800);
  assert.ok(product.busiest > SERVER_LIMIT);
});

test("caches: spreading only the top ten keeps every limit", () => {
  assert.ok(healthy(at("mixed")));
  assert.ok(!healthy(at("mixed", 50)));
});

test("caches: emptying all of them overloads the database, emptying one does not", () => {
  const s = run(init(), { type: "policy", policy: "mixed" });
  const all = run(s, { type: "empty", which: "all" }), one = run(s, { type: "empty", which: "one" });
  assert.ok(all.slices[0].db * 10 > DB_LIMIT && report(all.cluster, all.slices).failed > 0);
  assert.equal(report(one.cluster, one.slices).failed, 0);
  assert.equal(all.slices.at(-1)!.failed, 0);
});

test("caches: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "same" }, { type: "policy", policy: "product" });
  assert.ok(s.revealed && challengeDone(s, "hot") && !challengeDone(s, "both"));
  s = run(s, { type: "policy", policy: "mixed" }, { type: "empty", which: "all" });
  assert.ok(challengeDone(s, "both") && challengeDone(s, "cliff"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
