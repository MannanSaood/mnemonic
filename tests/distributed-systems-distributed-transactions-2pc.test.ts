import { test } from "node:test";
import assert from "node:assert/strict";
import { DBS, inDoubt, init, next, result, step, waiting, type Action, type Db, type State } from "../src/playgrounds/distributed-systems-distributed-transactions-2pc/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const go = (k: number): Action[] => Array.from({ length: k }, () => ({ type: "next" }));
const crash: Action = { type: "crash" }, restart: Action = { type: "restart" }, wait: Action = { type: "wait" }, ask: Action = { type: "ask" };
const force = (db: Db, outcome: "commit" | "abort"): Action => ({ type: "force", db, outcome });

test("2pc: seven steps commit all three, and one no aborts all three", () => {
  const s = run(init(), ...go(7));
  assert.equal(result(s), "commit");
  assert.equal(next(s), null);
  const no = run(init(), { type: "vote", db: "ledger" }, ...go(7));
  assert.equal(result(no), "abort");
});

test("2pc: a crash before any vote frees everybody without help", () => {
  const s = run(init(), crash, wait);
  assert.equal(result(s), "abort");
  assert.ok(s.done.includes("free"));
});

test("2pc: after three yes votes everybody is stuck for as long as the coordinator is down", () => {
  const s = run(init(), ...go(3), crash, wait, wait, ask, wait);
  assert.deepEqual(inDoubt(s), DBS);
  assert.equal(s.parts.wallet.held, 90);
  assert.equal(waiting(s.parts.wallet), 9);
  assert.ok(s.done.includes("stuck"));
  const back = run(s, restart, ...go(3));
  assert.equal(result(back), "abort", "no decision in the log means abort");
});

test("2pc: the decision in the log survives the crash", () => {
  const s = run(init(), ...go(4), crash, wait, restart, ...go(3));
  assert.equal(result(s), "commit");
  assert.ok(s.done.includes("resume"));
});

test("2pc: one database that knows, or one that never voted, lets the others move on", () => {
  const told = run(init(), ...go(5), crash, ask);
  assert.equal(result(told), "commit");
  assert.ok(told.done.includes("peers"));
  const early = run(init(), ...go(2), crash, ask);
  assert.equal(result(early), "abort");
});

test("2pc: forcing a result can contradict the log", () => {
  const s = run(init(), ...go(4), crash, force("wallet", "abort"), restart, ...go(2));
  assert.equal(result(s), "mixed");
  assert.ok(s.done.includes("split"));
});

test("2pc: without forcing, no sequence of steps ever mixes results", () => {
  let seed = 11;
  const rnd = (k: number) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let game = 0; game < 500; game++) {
    let s = init();
    for (let i = 0; i < 25; i++) {
      s = step(s, ([{ type: "next" }, { type: "next" }, { type: "next" }, crash, restart, wait, ask, { type: "vote", db: DBS[rnd(3)] }] as Action[])[rnd(8)]);
      assert.notEqual(result(s), "mixed");
    }
  }
});
