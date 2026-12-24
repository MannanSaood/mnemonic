import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CAP, USED_AT_START, everyOrder, init, over, revealed, step, type Action, type Prog, type Size, type State } from "../src/playgrounds/concurrency-cas-and-consensus/model.ts";

const T = "concurrency-cas-and-consensus: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const at = (prog: Prog, n: Size) => run(init(), { type: "prog", prog }, { type: "size", n });
const order = (s: State, o: string) => [...o].reduce((x, c) => step(x, { type: "step", i: "ABCD".indexOf(c) }), s);
const results = (s: State) => s.w.th.map((t) => t.result);

test(T + "read then write: two threads both see none and use different replicas", () => {
  const s = order(init(), "ABAABB");
  assert.deepEqual(results(s), [1, 2]);
  assert.equal(s.hand.bad, 1);
  assert.match(s.note, /disagree/);
});

test(T + "test-and-set: two threads agree in every order, three do not", () => {
  assert.equal(everyOrder("tas", 2).bad, 0);
  assert.ok(everyOrder("tas", 3).bad > 0);
  const s = order(at("tas", 3), "ABCCABCAB");
  assert.deepEqual(results(s), [2, 1, 3]);
  assert.equal(ANSWER, "two");
  assert.ok(revealed(s));
});

test(T + "compare-and-swap agrees for 2, 3 and 4 threads in every order", () => {
  for (const n of [2, 3, 4] as Size[]) {
    const t = everyOrder("cas", n);
    assert.equal(t.bad, 0);
    assert.equal(t.example, null);
  }
  assert.equal(everyOrder("cas", 2).total, 6);
  assert.equal(everyOrder("cas", 3).total, 90);
  assert.equal(everyOrder("cas", 4).total, 2520);
  const s = order(at("cas", 3), "CABCAB");
  assert.deepEqual(results(s), [3, 3, 3], "the losers use the winner's replica");
  assert.equal(s.hand.failedCas, 2);
});

test(T + "read then write disagrees for every size", () => {
  for (const n of [2, 3, 4] as Size[]) assert.ok(everyOrder("plain", n).bad > 0);
});

test(T + "retry loop: a stale CAS fails, rereads and still gets its slot; the third thread is refused", () => {
  let s = order(at("loop", 3), "ABA");
  assert.equal(s.w.used, USED_AT_START + 1);
  s = order(s, "B");
  assert.equal(s.hand.failedCas, 1);
  s = order(s, "BBC");
  assert.ok(over(s.w));
  assert.deepEqual(results(s), [1, 1, 0]);
  assert.equal(s.w.used, CAP);
  for (const n of [2, 3, 4] as Size[]) assert.equal(everyOrder("loop", n).bad, 0);
});

test(T + "the example button replays a real disagreement and leaves the hand counts alone", () => {
  const s = run(at("tas", 3), { type: "every" }, { type: "every" }, { type: "example" });
  assert.equal(s.rows.length, 1);
  assert.ok(over(s.w));
  assert.match(s.note, /disagree/);
  assert.equal(s.hand.runs, 0);
  assert.equal(run(at("cas", 3), { type: "example" }).trace.length, 0);
});

test(T + "steps of finished or missing threads do nothing; reset clears", () => {
  const s = order(init(), "AAA");
  assert.equal(order(s, "A"), s);
  assert.equal(order(s, "C"), s);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
