import { test } from "node:test";
import assert from "node:assert/strict";
import { APP, RING, TABLE, appInMemory, init, scanInMemory, step, summary, type Action, type State } from "../src/playgrounds/databases-buffer-pool/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const all: Action = { type: "read", pages: TABLE };

test("buffer pool: an export through the index pushes out most customer pages", () => {
  const s = run(init(), { type: "guess", guess: "all" }, all);
  assert.equal(appInMemory(init().pools.index), APP);
  assert.equal(appInMemory(s.pools.index), 9);
  assert.equal(s.pools.index.misses, 30);
  assert.equal(s.pools.index.uses, 80);
  assert.equal(s.revealed, true);
  assert.match(summary(s)!, /go to disk 30 times, with a sequential scan 0 times/);
});

test("buffer pool: a sequential scan stays in its ring", () => {
  let s = init();
  for (let i = 0; i < 8; i++) {
    s = run(s, { type: "read", pages: 20 });
    assert.ok(scanInMemory(s.pools.seq) <= RING);
    assert.equal(appInMemory(s.pools.seq), APP);
  }
  assert.equal(s.pools.seq.misses, 0);
});

test("buffer pool: busy pages defend themselves, and still lose some reads", () => {
  const s = run(init(), all, { type: "traffic", traffic: "busy" }, all);
  assert.equal(appInMemory(s.pools.index), 20);
  assert.equal(s.pools.index.misses, 80);
  assert.equal(s.pools.index.uses, 640);
  assert.equal(s.pools.seq.misses, 0);
});

test("buffer pool: twice the memory delays the damage", () => {
  let s = run(init(), all, { type: "buffers", buffers: 64 }, { type: "read", pages: 80 });
  assert.equal(s.pools.index.misses, 0);
  s = run(s, all);
  assert.equal(s.pools.index.misses, 9);
  assert.match(summary(s)!, /from 30 to 9 and did not make it safe/);
});

test("buffer pool: small steps equal one big one, settings wait for the first run, reset", () => {
  let a = init();
  for (let i = 0; i < 8; i++) a = step(a, { type: "read", pages: 20 });
  assert.deepEqual(a, step(init(), all));
  assert.equal(step(a, all), a);
  const fresh = init();
  assert.equal(step(fresh, { type: "traffic", traffic: "busy" }), fresh);
  assert.equal(step(a, { type: "guess", guess: "none" }).guess, null);
  assert.deepEqual(step(a, { type: "reset" }), init());
});
