import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, ROUNDS, init, move, revealed, runJob, runMany, start, step, stuck, type Action, type Kind, type State } from "../src/playgrounds/concurrency-barriers/model.ts";

const T = "concurrency-barriers: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const moves = (kind: Kind, plan: string) => [...plan].reduce((s, c) => move(s, "ABC".indexOf(c)).sim, start(kind));

test(T + "the six guided moves hang the counting barrier", () => {
  const s = moves("count", "ABCCAB");
  assert.ok(stuck(s));
  assert.equal(s.count, 1);
  assert.equal(ANSWER, "sleep");
});
test(T + "the same moves are harmless with a round number", () => {
  const s = moves("round", "ABCCAB");
  assert.ok(!stuck(s));
  assert.deepEqual(s.workers.map((w) => w.done), [1, 1, 1]);
});
test(T + "without a fast worker the counting barrier works", () => {
  const s = moves("count", "ABCABABC");
  assert.ok(!stuck(s) && s.workers.every((w) => w.done >= 1));
});
test(T + "1,000 jobs: 140 hang with a count, none with a round number", () => {
  assert.equal(runMany("count").hung, 140);
  assert.equal(runMany("round").hung, 0);
  assert.deepEqual(runJob("round", 5), { hung: false, rounds: ROUNDS });
});
test(T + "nobody is ever more than one round ahead", () => {
  let s = start("round"), x = 7;
  for (let n = 0; n < 500; n++) {
    x = (x * 48271) % 2147483647;
    s = move(s, x % 3).sim;
    const done = s.workers.map((w) => w.done);
    assert.ok(Math.max(...done) - Math.min(...done) <= 1);
  }
});
test(T + "the guided run through the page's actions", () => {
  const s = play(init(), { type: "guess", guess: "go" }, ...[0, 1, 2, 2, 0, 1].map((i): Action => ({ type: "move", i })));
  assert.ok(revealed(s) && s.hungBy === "ABCCAB");
  assert.equal(step(s, { type: "guess", guess: "sleep" }).guess, "go");
  assert.equal(step(s, { type: "move", i: 0 }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
