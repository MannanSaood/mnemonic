import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CUSTOMERS, STOCK, finished, init, revealed, run, simulate, step, verdict, type Action, type Reads, type State } from "../src/playgrounds/concurrency-concurrency-models/model.ts";

const T = "concurrency-concurrency-models: ";
const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const READS: Reads[] = ["none", "owner", "copy"];

test(T + "ask, then set: every customer gets one of three units", () => {
  assert.equal(ANSWER, String(CUSTOMERS));
  for (const reads of READS) assert.ok(simulate({ protocol: "ask", reads }).sold > STOCK);
  const r = simulate({ protocol: "ask", reads: "none" });
  assert.notEqual(r.sold + r.left, STOCK, "the count is wrong too");
});

test(T + "one message that decides never sells too much, whatever the reads do", () => {
  for (const reads of READS) {
    const r = simulate({ protocol: "decide", reads });
    assert.equal(r.sold, STOCK);
    assert.equal(r.left, 0);
    for (const h of r.handled) assert.ok(h.left >= 0);
  }
});

test(T + "the owner handles one message per tick, in order of arrival", () => {
  for (const protocol of ["ask", "decide"] as const) for (const reads of READS) {
    const { handled } = simulate({ protocol, reads });
    assert.ok(handled.every((h, i) => i === 0 || h.tick > handled[i - 1].tick));
    assert.ok(handled.every((h, i) => i === 0 || h.tick - h.waited >= handled[i - 1].tick - handled[i - 1].waited));
  }
});

test(T + "page views in the mailbox hold up customers, a copy does not", () => {
  const owner = simulate({ protocol: "decide", reads: "owner" }), copy = simulate({ protocol: "decide", reads: "copy" });
  assert.ok(owner.wait >= 10);
  assert.equal(copy.wait, 0);
  assert.equal(copy.pageReads, owner.pageReads);
  assert.ok(copy.staleReads > 0 && copy.staleReads < copy.pageReads);
});

test(T + "the guided run: predict, step, repair", () => {
  let s = go(init(), { type: "guess", guess: "3" }, { type: "next" }, { type: "next" });
  assert.equal(s.shown, 2);
  assert.equal(revealed(s), false);
  s = go(s, { type: "end" });
  assert.ok(finished(s) && revealed(s));
  assert.equal(go(s, { type: "next" }), s);
  assert.equal(go(s, { type: "guess", guess: "6" }).guess, "3");
  assert.equal(verdict(s).good, false);
  s = go(s, { type: "set", set: { protocol: "decide" } });
  assert.equal(s.shown, 0);
  s = go(s, { type: "end" }, { type: "set", set: { reads: "copy" } });
  while (!finished(s)) s = step(s, { type: "next" });
  assert.equal(s.tried.length, 3);
  assert.equal(verdict(s).good, true);
  assert.equal(run(s).sold, STOCK);
  assert.equal(go(s, { type: "reset" }).tried.length, 0);
});
