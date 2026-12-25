import { test } from "node:test";
import assert from "node:assert/strict";
import {
  goals, init, keyed, results, step,
  type Action, type Attack, type Question, type State,
} from "../src/playgrounds/security-authentication-protocols/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.log[s.log.length - 1];
const watch: Action = { type: "watch" }, wait: Action = { type: "wait" };
const attack = (value: Attack): Action => ({ type: "attack", value });
const question = (value: Question): Action => ({ type: "question", value });
const named: Action = { type: "named", value: true };

test("auth protocol: a copied proof logs in again, at any later time (the predict answer)", () => {
  let s = run(init(), watch, attack("replay"));
  assert.equal(last(s).accepted, true);
  s = run(s, wait, wait, wait, attack("replay"));
  assert.deepEqual([last(s).accepted, last(s).waited], [true, 3]);
  assert.equal(goals(s).replay, true);
});

test("auth protocol: naming the receiver does not stop a replay to that receiver", () => {
  assert.equal(last(run(init(), named, watch, attack("replay"))).accepted, true);
});

test("auth protocol: the time to the minute works until the minute is over", () => {
  let s = run(init(), question("minute"), watch, attack("replay"));
  assert.equal(last(s).accepted, true);
  s = run(s, wait, attack("replay"));
  assert.equal(last(s).accepted, false);
  assert.equal(goals(s).minute, true);
});

test("auth protocol: a new question stops the replay, and not the two ways of getting a fresh answer", () => {
  const s = run(init(), question("random"), watch, attack("replay"), attack("reflect"), attack("relay"));
  assert.deepEqual(s.log.map((t) => t.accepted), [false, true, true]);
  assert.equal(goals(s).fresh, true);
  assert.equal(goals(s).safe, false);
});

test("auth protocol: a new question and a name stop all three", () => {
  const s = run(init(), question("random"), named, watch, attack("replay"), attack("reflect"), attack("relay"));
  assert.deepEqual(s.log.map((t) => t.accepted), [false, false, false]);
  assert.equal(goals(s).safe, true);
  assert.equal(results(s).relay!.accepted, false);
});

test("auth protocol: the full table, and the real terminal always gets in", () => {
  const wins: Record<string, string> = {};
  for (const q of ["none", "minute", "random"] as Question[]) for (const n of [false, true]) {
    let s = run(init(), question(q), { type: "named", value: n }, watch);
    assert.equal(s.shown.at(-1)!.text, "Welcome, till-7");
    s = run(s, attack("replay"), attack("reflect"), attack("relay"));
    wins[`${q} ${n}`] = s.log.filter((t) => t.accepted).map((t) => t.attack).join(" ");
  }
  assert.deepEqual(wins, {
    "none false": "replay reflect relay", "none true": "replay",
    "minute false": "replay reflect relay", "minute true": "replay",
    "random false": "reflect relay", "random true": "",
  });
});

test("auth protocol: random questions differ, proofs never contain the key, a new design drops the copy, reset resets", () => {
  let s = run(init(), question("random"));
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) { s = step(s, watch); seen.add(s.copy!.proof); }
  assert.equal(seen.size, 200);
  assert.notEqual(keyed("a"), keyed("b"));
  s = step(s, named);
  assert.equal(s.copy, null);
  assert.deepEqual(step(s, attack("replay")), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
