import { test } from "node:test";
import assert from "node:assert/strict";
import { MAJORITY, N, fate, holders, init, step, successors, tally, votes, type Action, type State } from "../src/playgrounds/distributed-systems-raft-log-replication/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const write: Action = { type: "write" };
const all: Action = { type: "sendAll" };
const send = (to: number): Action => ({ type: "send", to });
const crash = (id: number): Action => ({ type: "crash", id });
const up = (id: number): Action => ({ type: "restart", id });
const elect = (id: number): Action => ({ type: "elect", id });

test("raft log: on the leader alone, a payout dies with the leader and is overwritten later", () => {
  const s = run(init(), write);
  assert.equal(fate(s, 2), "open");
  assert.deepEqual(successors(s, 2), { with: [], without: [1, 2, 3, 4] });
  const t = run(s, crash(0), elect(1), write, all, up(0), send(0));
  assert.equal(fate(t, 2), "gone");
  assert.equal(fate(t, 3), "told");
  assert.deepEqual(t.servers[0].log.map((e) => e.id), [1, 3]);
  assert.ok(t.done.includes("lose"));
});

test("raft log: on two of five the next leader decides", () => {
  const s = run(init(), write, send(1));
  assert.equal(fate(s, 2), "open");
  assert.deepEqual(successors(s, 2), { with: [1], without: [2, 3, 4] });
  const kept = run(s, crash(0), elect(1), write, all);
  assert.equal(fate(kept, 2), "told", "it commits together with the new leader's own entry");
  assert.ok(kept.done.includes("ghost"));
  const lost = run(s, crash(0), crash(1), elect(2));
  assert.equal(lost.leader, 2, "S3, S4 and S5 are enough");
});

test("raft log: on three of five every possible leader has it", () => {
  const s = run(init(), write, send(1), send(2));
  assert.equal(fate(s, 2), "told");
  assert.deepEqual(successors(s, 2), { with: [1, 2], without: [] });
  const t = run(s, crash(0), elect(3));
  assert.equal(t.leader, null);
  assert.deepEqual(votes(t, 3).no, [1, 2]);
  assert.ok(t.done.includes("refused"));
});

test("raft log: a copy on a majority from an older term is not safe (the paper's figure 8)", () => {
  const s = run(init(), write, send(1), crash(0), elect(4), write, crash(4), up(0), elect(0), send(2));
  assert.equal(holders(s, 2).length, MAJORITY);
  assert.equal(fate(s, 2), "open", "the leader of a later term does not count it");
  const lost = run(s, crash(0), up(4), elect(4), send(1), send(2));
  assert.ok(lost.done.includes("old"));
  assert.deepEqual(lost.overwritten, [2]);
  const safe = run(s, write, send(1), send(2));
  assert.equal(fate(safe, 2), "told");
  assert.equal(run(safe, crash(0), up(4), elect(4)).leader, null, "S5 can no longer win");
});

test("raft log: whatever happens, a committed payout is never lost or replaced", () => {
  let seed = 7;
  const rnd = (k: number) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let game = 0; game < 300; game++) {
    let s = init();
    for (let i = 0; i < 60; i++) {
      const id = rnd(N), was = s.committed;
      s = step(s, [write, send(id), send(id), send(id), crash(id), up(id), elect(id), elect(id)][rnd(8)]);
      assert.deepEqual(s.committed.slice(0, was.length), was);
      assert.ok(tally(s).safe);
      for (const c of s.committed) assert.ok(holders(s, c).length >= MAJORITY);
    }
    const t = tally(s);
    assert.equal(t.told + t.open + t.gone, s.payouts);
  }
});

test("raft log: with three servers down nothing commits and nobody is elected", () => {
  const s = run(init(), crash(2), crash(3), crash(4), write, all);
  assert.equal(fate(s, 2), "open");
  assert.equal(run(s, crash(1), crash(0), up(0), up(1), elect(0)).leader, null);
});
