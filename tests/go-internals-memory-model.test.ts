import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, POSSIBLE, SIGNALS, WAITS, found, init, judge, loader, revealed, step, swapSeen, type Action, type Setup, type State } from "../src/playgrounds/go-internals-memory-model/model.ts";

const T = "go-internals-memory-model: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const at = (signal: Setup["signal"], wait: Setup["wait"], cap: 0 | 1 = 0, late = false) => judge({ signal, wait, cap, late });

test(T + "a plain flag promises neither the table nor an end to the loop", () => {
  const s = run(init(), { type: "ask" });
  const v = judge(s);
  assert.equal(v.kind, "race");
  assert.equal(v.edge, false);
  assert.equal(v.outcomes.length, 4);
  assert.ok(v.outcomes.some((o) => o.text.includes("never end")));
  assert.ok(revealed(s));
  assert.equal(ANSWER, "broken");
});

test(T + "sleeping orders nothing, whatever the loader does", () => {
  for (const sig of SIGNALS) assert.equal(at(sig, "sleep").kind, "race");
});

test(T + "atomic, send and close each give an edge, and the read has one possible result", () => {
  for (const v of [at("store", "load"), at("send", "recv"), at("send", "recv", 1), at("close", "recv"), at("close", "recv", 1)]) {
    assert.equal(v.kind, "ordered");
    assert.deepEqual(v.outcomes.map((o) => o.bad), [false]);
  }
});

test(T + "announcing before filling loses the guarantee although the edge is there", () => {
  const v = at("store", "load", 0, true);
  assert.equal(v.kind, "race");
  assert.equal(v.edge, true);
  assert.deepEqual(loader({ signal: "store", wait: "load", cap: 0, late: true }).map((l) => l.id), ["signal", "write"]);
});

test(T + "a receive orders the send on an unbuffered channel only", () => {
  assert.equal(at("recv", "send", 0).kind, "ordered");
  assert.equal(at("recv", "send", 1).kind, "race");
  const s = run(init(), { type: "set", signal: "recv", wait: "send" }, { type: "ask" }, { type: "set", cap: 1 }, { type: "ask" });
  assert.ok(swapSeen(s));
  assert.equal(found(s), 1);
});

test(T + "a mutex removes the race and leaves the order open; one-sided locking does nothing", () => {
  assert.equal(at("unlock", "lock").kind, "either");
  assert.equal(at("unlock", "lock").outcomes.length, 2);
  assert.equal(at("flag", "lock").kind, "race");
  assert.equal(at("unlock", "lock", 0, true).kind, "race");
});

test(T + "mismatched pairs hang or panic", () => {
  assert.equal(at("store", "recv").kind, "stuck");
  assert.equal(at("send", "send", 0).kind, "stuck");
  assert.equal(at("send", "send", 1).kind, "race");
  assert.equal(at("close", "send").kind, "panic");
  assert.equal(at("send", "sleep", 0, true).kind, "stuck");
});

test(T + "exactly four pairs work, and repeats are counted once", () => {
  assert.equal(POSSIBLE, 4);
  let s = init();
  for (const signal of SIGNALS) for (const wait of WAITS) s = run(s, { type: "set", signal, wait }, { type: "ask" }, { type: "ask" });
  assert.equal(s.tries.length, 36);
  assert.equal(found(s), 4);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
