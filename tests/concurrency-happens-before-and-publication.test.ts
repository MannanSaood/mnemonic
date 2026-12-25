import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, HANDOVERS, NEW, OLD, arrivals, blocked, explain, half, init, orders, request, step, triedNow, tryAll, type Action, type State } from "../src/playgrounds/concurrency-happens-before-and-publication/model.ts";

const T = "concurrency-happens-before-and-publication: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "plain write: the reference can arrive first and a request finds an empty table", () => {
  const s = run(init(), { type: "guess", guess: "no" }, { type: "land", write: "ref" }, { type: "request" });
  assert.deepEqual(s.log[0].seen, { table: "new", gateway: null, fee: null });
  assert.ok(half(s.log[0].seen) && s.caught);
  assert.equal(ANSWER, "yes");
  assert.match(explain(s.log[0].seen), /gateway is empty and the fee is 0/);
  assert.equal(run(s, { type: "guess", guess: "yes" }).guess, "no", "the guess is locked");
});

test(T + "before the reference arrives a request uses the old table, after all three the new one", () => {
  assert.deepEqual(request(["gateway", "fee"]), OLD);
  assert.deepEqual(request(["fee", "gateway", "ref"]), NEW);
});

test(T + "lock on both sides, atomic and channel hold the reference back", () => {
  for (const hand of ["lock", "atomic", "channel"] as const) {
    const s = run(init(), { type: "hand", hand }, { type: "land", write: "ref" });
    assert.deepEqual(s.landed, []);
    assert.match(blocked(s.setup, s.landed, "ref")!, /gateway and the fee/);
    assert.equal(run(s, { type: "land", write: "fee" }, { type: "land", write: "gateway" }, { type: "land", write: "ref" }).landed.length, 3);
  }
});

test(T + "every order: 3 of the 10 designs are safe", () => {
  const safe = HANDOVERS.flatMap((hand) => (["full", "early"] as const).filter((when) => tryAll({ hand, when }).bad === 0).map((when) => hand + when));
  assert.deepEqual(safe, ["lockfull", "atomicfull", "channelfull"]);
  for (const h of HANDOVERS) assert.equal(orders(h), safe.includes(h + "full"));
});

test(T + "the counts named in the lesson", () => {
  assert.equal(arrivals({ hand: "plain", when: "full" }).length, 6);
  assert.equal(arrivals({ hand: "atomic", when: "full" }).length, 2);
  assert.deepEqual(tryAll({ hand: "plain", when: "full" }), { total: 120, bad: 15 });
  assert.deepEqual(tryAll({ hand: "half", when: "full" }), { total: 120, bad: 15 });
  assert.deepEqual(tryAll({ hand: "atomic", when: "full" }), { total: 40, bad: 0 });
  assert.deepEqual(tryAll({ hand: "atomic", when: "early" }), { total: 60, bad: 1 });
});

test(T + "try all adds one row per design; a new design clears the machine", () => {
  let s = run(init(), { type: "all" }, { type: "all" });
  assert.equal(s.tried.length, 1);
  assert.ok(s.caught && triedNow(s));
  s = run(s, { type: "land", write: "fee" }, { type: "hand", hand: "atomic" });
  assert.deepEqual([s.landed, triedNow(s)], [[], undefined]);
  s = run(s, { type: "all" }, { type: "when", when: "early" }, { type: "all" });
  assert.equal(s.tried.length, 3);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
