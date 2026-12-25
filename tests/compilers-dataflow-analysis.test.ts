import { test } from "node:test";
import assert from "node:assert/strict";
import { ASK, badRun, before, flow, init, settled, step, type Action, type Fix, type Merge, type Question, type State } from "../src/playgrounds/compilers-dataflow-analysis/model.ts";

const play = (s: State, ...as: Action[]) => as.reduce(step, s);
const none = { recheck: false, mask: false };

test("one pass calls the charge safe, and a run with a retry proves it wrong", () => {
  const s = play(init(), { type: "pass" }, { type: "ask" });
  assert.deepEqual(s.known, [false, true, true, true, true]);
  assert.equal(s.answer!.says, "safe");
  assert.equal(s.answer!.settled, false);
  assert.deepEqual(s.answer!.bad, [0, 1, 2, 3, 1]);
  assert.equal(s.goals.early, true);
});

test("repeating until nothing changes takes three passes and warns", () => {
  const s = play(init(), { type: "settle" }, { type: "ask" });
  assert.deepEqual(s.known, [false, false, false, false, false]);
  assert.deepEqual([s.passes, s.visits, s.answer!.says, s.goals.settled], [3, 15, "warn", true]);
});

test("block by block: the charge flips when it is worked out again", () => {
  let s = play(init(), ...[0, 1, 2, 3].map((i) => ({ type: "visit", i }) as const));
  assert.equal(s.known[1], true);
  s = step(s, { type: "visit", i: 1 });
  assert.deepEqual(s.last, { i: 1, was: true, now: false });
});

test("a block with nothing known before it cannot be worked out", () => {
  const s = step(init(), { type: "visit", i: 3 });
  assert.deepEqual([s.known[3], s.visits], [null, 0]);
});

test("the card question: keeping only what all agree on misses the leak", () => {
  let s = play(init(), { type: "question", q: "card" }, { type: "settle" }, { type: "ask" });
  assert.deepEqual([s.answer!.says, s.answer!.bad, s.answer!.settled], ["safe", [0, 1, 2, 4], true]);
  assert.equal(s.goals.merge, false);
  s = play(s, { type: "merge", merge: "any" }, { type: "settle" }, { type: "ask" });
  assert.equal(s.answer!.says, "warn");
  assert.equal(s.goals.merge, true);
});

test("the checked question: gathering from any way in misses the unchecked charge", () => {
  const s = play(init(), { type: "merge", merge: "any" }, { type: "settle" }, { type: "ask" });
  assert.deepEqual([s.answer!.says, s.answer!.settled, s.answer!.bad !== null], ["safe", true, true]);
});

test("with the right merge and a settled state the answer matches the real runs, for every repair", () => {
  for (const recheck of [false, true]) for (const mask of [false, true]) for (const q of ["checked", "card"] as Question[]) {
    const s = play({ ...init(), q, merge: ASK[q].right, fixes: { recheck, mask } }, { type: "settle" }, { type: "ask" });
    assert.equal(s.answer!.says === "warn", s.answer!.bad !== null, `${q} ${recheck} ${mask}`);
  }
});

test("the order of the visits does not change where it settles", () => {
  for (const q of ["checked", "card"] as Question[]) for (const merge of ["all", "any"] as Merge[]) {
    const want = play({ ...init(), q, merge }, { type: "settle" }).known;
    for (const order of [[4, 3, 2, 1, 0], [2, 0, 3, 1, 4], [1, 4, 0, 2, 3]]) {
      let s: State = { ...init(), q, merge };
      for (let n = 0; n < 12; n++) s = play(s, ...order.map((i) => ({ type: "visit", i }) as const));
      assert.ok(settled(s));
      assert.deepEqual(s.known, want);
    }
  }
});

test("both repairs make both answers safe", () => {
  const fix = (f: Fix) => ({ type: "fix", fix: f }) as const;
  const s = play(init(), fix("recheck"), fix("mask"), { type: "settle" }, { type: "ask" },
    { type: "question", q: "card" }, { type: "merge", merge: "any" }, { type: "settle" }, { type: "ask" });
  assert.equal(s.goals.fix, true);
  assert.equal(badRun(flow({ recheck: true, mask: true }), "checked"), null);
});

test("the start of the flow knows nothing, and reset restores everything", () => {
  assert.equal(before(flow(none), [true, true, true, true, true], 0, "checked", "all"), false);
  assert.deepEqual(play(init(), { type: "settle" }, { type: "reset" }), init());
});
