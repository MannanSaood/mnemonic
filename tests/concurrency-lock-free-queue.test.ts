import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, EVENTS, MODES, PATIENCE, advance, chain, everyOrder, finished, init, linesOf, lost, over, revealed, step, world, type Action, type Mode, type State, type World } from "../src/playgrounds/concurrency-lock-free-queue/model.ts";

const T = "concurrency-lock-free-queue: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const S = (i: number): Action => ({ type: "step", i });
const F = (i: number): Action => ({ type: "run", i });
const mode = (m: Mode): Action => ({ type: "mode", mode: m });
const events = (w: World) => chain(w).slice(1).map((k) => EVENTS[k]);

test(T + "one thread after the other works in every version", () => {
  for (const m of MODES) {
    const s = play(init(), mode(m), F(0), F(1), F(2));
    assert.ok(over(s.w));
    assert.deepEqual([s.w.out, events(s.w)], [["login", "refund"], ["export"]], m);
  }
});

test(T + "waiting: a thread stopped between its two writes holds up the others", () => {
  let s = play(init(), S(0), S(0), F(1));
  assert.equal(finished(s.w, 1), false);
  assert.match(s.last!.text, /still not finished/);
  assert.equal(s.waited, PATIENCE / 2);
  s = play(s, F(2));
  assert.deepEqual(s.w.out, ["login"], "the shipper gets the event before the gap and then waits too");
  s = play(s, S(0), F(1), F(2));
  assert.ok(over(s.w), "once A runs again, all of them finish");
  assert.equal(revealed(s), false);
});

test(T + "helping: the others move the tail and go on, wherever A stops", () => {
  for (let k = 0; k <= 2; k++) {
    let s = play(init(), mode("help"));
    for (let j = 0; j < k; j++) s = step(s, S(0));
    s = play(s, F(1), F(2));
    assert.ok(finished(s.w, 1) && finished(s.w, 2), `A stopped after ${k}`);
    s = play(s, F(0));
    assert.equal(lost(s.w).length, 0);
    assert.equal(s.w.out.length + events(s.w).length, 3);
  }
  const s = play(init(), mode("help"), S(0), S(0), S(1), S(1));
  assert.equal(s.last!.kind, "help");
  assert.ok(revealed(s));
  assert.equal(ANSWER, "help");
});

test(T + "in every order each event is there exactly once, unless nodes are reused", () => {
  const help = everyOrder("help"), reuse = everyOrder("reuse");
  assert.deepEqual([help.total, help.bad], [96310, 0]);
  assert.deepEqual([reuse.total, reuse.bad], [96230, 300]);
  let seed = 11;
  for (let r = 0; r < 300; r++) {
    let w = world("help");
    while (!over(w)) { seed = (seed * 16807) % 2147483647; const i = seed % 3; if (!finished(w, i)) w = advance(w, i).w; }
    assert.deepEqual([...w.out, ...events(w)].sort(), ["export", "login", "refund"]);
    assert.equal(w.next[w.tail], -1, "at rest the tail is the last node");
  }
});

test(T + "ABA: the swap succeeds on a node that has left the queue", () => {
  let s = play(init(), mode("reuse"), S(0), F(1), F(2), S(0));
  assert.equal(s.last!.kind, "bad");
  assert.deepEqual(lost(s.w), ["refund"]);
  s = play(s, S(0));
  assert.deepEqual(lost(s.w), ["refund"], "A believes that it is done");
  const safe = play(init(), mode("help"), S(0), F(1), F(2), S(0));
  assert.equal(safe.last!.kind, "fail");
  assert.deepEqual(lost(play(safe, F(0)).w), []);
});

test(T + "every order, the example and reset", () => {
  let s = play(init(), { type: "every" });
  assert.equal(s.rows.length, 0, "the waiting version may never end");
  s = play(s, mode("reuse"), { type: "every" }, { type: "every" }, { type: "example" });
  assert.equal(s.rows.length, 1);
  assert.equal(lost(s.w).length, 1);
  assert.equal(play(s, { type: "guess", guess: "wait" }).guess === "wait", !revealed(s));
  assert.equal(linesOf(world("help"), 0).length, 3);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
