import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BANKS, bellmanFord, done, init, links, open, step, summary, truth, wrongOnes,
  type Action, type Fee, type State,
} from "../src/playgrounds/algorithms-shortest-paths/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (fee: Fee, ...a: Action[]) => run(init(), { type: "fee", fee }, ...a);
const rounds = (s: State) => { while (["idle", "running"].includes(bellmanFord(s))) s = step(s, { type: "round" }); return s; };

test("paths: with ordinary fees, settling the cheapest is always right", () => {
  const s = at("2", { type: "finish" });
  assert.deepEqual(s.settled, ["treasury", "hub", "partner", "local", "wire", "payee"]);
  assert.deepEqual(s.cost, truth("2"));
  assert.equal(s.cost.payee, 11);
  assert.equal(s.broken.length, 0);
  assert.match(summary(s), /all 6 costs are right\. The transfer costs 11¢/);
  assert.equal(s.revealed, false); // the prediction waits for the negative fee
});

test("paths: settling out of order breaks even with ordinary fees", () => {
  const s = at("2", { type: "settle", id: "treasury" }, { type: "settle", id: "hub" }, { type: "settle", id: "payee" }, { type: "finish" });
  assert.equal(s.skipped, 1);
  assert.deepEqual(wrongOnes(s), [{ bank: "payee", has: 13, real: 11 }]);
  assert.match(summary(s), /a cheaper route to payee came through local afterwards.*You quote 13¢ for a transfer that can go for 11¢/);
});

test("paths: a fee of −5 breaks the promise although the cheapest was settled every time", () => {
  const s = at("-5", { type: "finish" });
  assert.equal(s.skipped, 0);
  assert.deepEqual(s.broken[0], { bank: "hub", kept: 4, via: "partner", offered: 1 });
  assert.deepEqual(wrongOnes(s).map((w) => [w.bank, w.has, w.real]), [["hub", 4, 1], ["local", 7, 4], ["payee", 11, 8]]);
  assert.match(summary(s), /3 of 6 banks.*You quote 11¢ for a transfer that can go for 8¢/);
  assert.ok(s.revealed);
});

test("paths: settling the partner first happens to work with −5, and −1 does no harm", () => {
  const s = at("-5", { type: "settle", id: "treasury" }, { type: "settle", id: "partner" }, { type: "finish" });
  assert.equal(wrongOnes(s).length, 0);
  assert.match(summary(s), /happened to suit this network.*No rule promised it/);
  assert.match(summary(at("-1", { type: "finish" })), /rebate was too small to matter/);
});

test("paths: Bellman-Ford agrees with the truth, and a paying loop never settles", () => {
  for (const fee of ["2", "-1", "-5"] as const) {
    const s = rounds(at(fee));
    assert.equal(bellmanFord(s), "stable");
    assert.deepEqual({ ...s.rounds.at(-1) }, { ...truth(fee) });
    assert.ok(s.rounds.length <= BANKS.length);
  }
  const loop = rounds(at("-8", { type: "finish" }));
  assert.equal(bellmanFord(loop), "loop");
  assert.equal(loop.rounds.length, 6);
  assert.equal(truth("-8"), null);
  assert.match(summary(loop), /costs −1¢ per turn.*round 6 still improves/);
});

test("paths: every order of settling with ordinary fees is right when no cheaper bank was skipped", () => {
  const walk = (s: State): void => {
    if (done(s)) { if (!s.skipped) assert.equal(wrongOnes(s).length, 0); else assert.ok(summary(s).length > 0); return; }
    for (const id of open(s)) walk(step(s, { type: "settle", id }));
  };
  walk(at("2"));
  assert.equal(links("2").length, 9);
});

test("paths: guards, prediction lock, restart and reset", () => {
  const a = init();
  assert.equal(step(a, { type: "settle", id: "payee" }), a);
  let s = run(a, { type: "predict", value: "never" }, { type: "fee", fee: "-5" }, { type: "finish" }, { type: "predict", value: "negative" });
  assert.equal(s.prediction, "never");
  assert.equal(step(s, { type: "cheapest" }), s);
  s = step(s, { type: "restart" });
  assert.ok(s.revealed && s.fee === "-5" && !s.settled.length);
  assert.equal(summary(s), "");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
