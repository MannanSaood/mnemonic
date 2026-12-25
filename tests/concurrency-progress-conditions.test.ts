import { test } from "node:test";
import assert from "node:assert/strict";
import { AGAINST, ANSWER, DESIGNS, LINES, RUN_STEPS, advance, against, halfway, init, revealed, runOthers, step, world, type Action, type Design, type State } from "../src/playgrounds/concurrency-progress-conditions/model.ts";

const T = "concurrency-progress-conditions: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const A = { type: "step", i: 0 } as const;

test(T + "every design counts right when all threads run", () => {
  for (const d of DESIGNS) {
    let w = world(d);
    for (let k = 0; k < 400; k++) w = advance(w, (k * 7 + (k >> 2)) % 4).w;
    const half = w.design === "lock" && w.owner !== null && w.t[w.owner].pc === 3 ? 1 : 0;
    assert.equal(w.total, w.t.reduce((n, t) => n + t.done, 0) + half, d);
    assert.ok(w.total > 20);
  }
});

test(T + "a thread stopped with the lock stops everybody", () => {
  for (let k = 1; k <= 3; k++) {
    let s = init();
    for (let j = 0; j < k; j++) s = step(s, A);
    s = play(s, { type: "stop", i: 0 }, { type: "run" });
    assert.equal(s.rows.lock?.others, 0, `stopped after ${k}`);
    assert.match(s.last!.text, /finished nothing.*wait for A/);
  }
  const outside = play(init(), { type: "stop", i: 0 }, { type: "run" });
  assert.equal(outside.rows.lock, undefined, "stopped outside the lock proves nothing");
  assert.ok(outside.w.total > 0);
});

test(T + "without a lock the others go on, from any point where one stops", () => {
  for (const d of ["cas", "add"] as Design[]) for (let k = 0; k < LINES[d].length; k++) {
    let s = play(init(), { type: "design", design: d });
    for (let j = 0; j < k; j++) s = step(s, A);
    s = play(s, { type: "stop", i: 0 }, { type: "run" });
    assert.ok(s.w.total > 0, `${d} ${k}`);
    if (halfway(s.w) >= 0) assert.ok(s.rows[d]!.others! > 0);
  }
});

test(T + "lock-free: in every order, a failed swap means that somebody finished", () => {
  let seed = 3, w = world("cas"), since = [0, 0, 0, 0];
  for (let k = 0; k < 2000; k++) {
    seed = (seed * 16807) % 2147483647;
    const i = seed % 4, reading = w.t[i].pc === 0, h = advance(w, i);
    if (h.kind === "fail") assert.ok(h.w.total > since[i], "somebody finished between the read and the swap");
    w = h.w;
    if (reading) since = since.map((x, j) => (j === i ? w.total : x));
  }
});

test(T + "the scheduler can starve A except with one atomic add", () => {
  assert.equal(against("cas").t[0].done, 0);
  assert.ok(against("cas").t[1].done >= 5);
  assert.equal(against("lock").t[0].done, 0);
  assert.ok(against("lock").t[1].done >= 5);
  assert.equal(against("add").t[0].done, AGAINST);
  assert.equal(ANSWER, "yes");
});

test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "no" }, A, A, { type: "stop", i: 0 });
  assert.match(s.last!.text, /holds the lock/);
  assert.equal(step(s, A), s, "a stopped thread does not step");
  s = play(s, { type: "run" });
  assert.equal(s.rows.lock?.others, 0);
  s = play(s, { type: "stop", i: 0 }, { type: "run" });
  assert.ok(s.w.total > 0, "after resuming, all go on");
  s = play(s, { type: "design", design: "cas" }, A, { type: "stop", i: 0 }, { type: "run" });
  assert.equal(s.rows.cas?.others, 5);
  assert.equal(revealed(s), false);
  s = play(s, { type: "against" });
  assert.ok(revealed(s));
  assert.deepEqual([s.rows.cas?.a, s.rows.cas?.b], [0, 5]);
  s = play(s, { type: "design", design: "add" }, { type: "stop", i: 0 }, { type: "run" }, { type: "against" });
  assert.deepEqual([s.rows.add?.others, s.rows.add?.a], [RUN_STEPS, AGAINST]);
  assert.equal(play(s, { type: "guess", guess: "yes" }).guess, "no");
  assert.equal(runOthers({ ...world("add"), t: world("add").t.map((t) => ({ ...t, stopped: true })) }).total, 0);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
