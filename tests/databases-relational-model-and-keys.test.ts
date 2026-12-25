import { test } from "node:test";
import assert from "node:assert/strict";
import { acmePayouts, everyOrder, init, step, summary, tally, type Action, type State } from "../src/playgrounds/databases-relational-model-and-keys/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go = (prog: "portal" | "import"): Action => ({ type: "step", prog });

test("keys: two programs that both look first still pay twice", () => {
  const s = run(init(), { type: "guess", guess: "one" }, { type: "both", how: "together" });
  assert.equal(acmePayouts(s), 2);
  assert.equal(s.revealed, true);
  assert.deepEqual(s.rows.map((r) => r.id), [1, 2]); // different ids, same invoice
  assert.match(summary(s)!, /You ran 1 invoice, and 1 was paid twice: \$1,200 too much\. The two programs can take their steps in 20 orders, and 18 of them pay twice\./);
});

test("keys: one after the other works, which is why tests pass", () => {
  const s = run(init(), { type: "both", how: "turn" });
  assert.equal(acmePayouts(s), 1);
  assert.equal(s.phase.import, "skipped");
  assert.equal(s.revealed, false);
});

test("keys: the unique key makes the second insert wait, then refuses it", () => {
  let s = run(init(), { type: "rule", rule: "pair" }, go("portal"), go("import"), go("portal"), go("import"));
  assert.equal(s.phase.import, "waiting");
  assert.equal(run(s, go("import")), s);
  s = run(s, go("portal"));
  assert.deepEqual(s.phase, { portal: "paid", import: "refused" });
  assert.equal(acmePayouts(s), 1);
  assert.deepEqual(everyOrder("pair", false), { orders: 20, twice: 0 });
  assert.deepEqual(everyOrder("none", false), { orders: 20, twice: 18 });
});

test("keys: if the first program crashes, the one that waited gets its row", () => {
  let s = run(init(), { type: "rule", rule: "pair" }, go("portal"), go("import"), go("portal"), go("import"), { type: "crash", prog: "portal" });
  assert.deepEqual(s.phase, { portal: "failed", import: "inserted" });
  s = run(s, go("import"));
  assert.equal(acmePayouts(s), 1);
});

test("keys: a key on the number alone refuses another supplier's invoice", () => {
  const wrong = run(init(), { type: "rule", rule: "number" }, { type: "both", how: "together" }, { type: "birch" });
  assert.equal(wrong.birch, "refused");
  assert.equal(tally(wrong).refusedReal, 1);
  assert.match(summary(wrong)!, /One real invoice was refused/);
  const right = run(init(), { type: "rule", rule: "pair" }, { type: "both", how: "together" }, { type: "birch" });
  assert.equal(right.birch, "paid");
  assert.equal(tally(right).refusedReal, 0);
  // the other way round: Birch came first, and Acme gets nothing
  const first = run(init(), { type: "rule", rule: "number" }, { type: "birch" }, { type: "both", how: "together" });
  assert.equal(acmePayouts(first), 0);
  assert.equal(tally(first).refusedReal, 1);
});

test("keys: the key compares what is stored, so another spelling gets through", () => {
  const s = run(init(), { type: "rule", rule: "pair" }, { type: "spelling", lower: true }, { type: "both", how: "turn" });
  assert.equal(acmePayouts(s), 2);
  assert.equal(everyOrder("pair", true).twice, 20);
});

test("keys: results add up over invoices, and reset starts over", () => {
  const s = run(init(), { type: "both", how: "together" }, { type: "rule", rule: "pair" }, { type: "both", how: "together" }, { type: "next" });
  assert.deepEqual(tally(s), { invoices: 2, twice: 1, refusedReal: 0 });
  assert.equal(s.invoice, 206);
  assert.equal(summary(init()), null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
