import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CHALLENGES, MAX_EVENTS, grow, init, simulate, step, type Action, type State } from "../src/playgrounds/rust-collections/model.ts";

const play = (s: State, ...types: (Action | "fresh" | "anon" | "known" | "undo")[]) => types.map((t) => (typeof t === "string" ? ({ type: t } as Action) : t)).reduce(step, s);

test("rust-collections: a push into a full Vec moves it, and the held reference writes to the freed block", () => {
  const s = play(init(), "fresh", "anon");
  const run = simulate(s);
  assert.equal(run.moves, 1);
  assert.equal(run.copied, 4);
  assert.equal(run.live.cap, 8);
  assert.equal(run.target, "block A");
  assert.equal(run.sent0, 20);
  assert.equal(run.live.counters[0].units, 10, "the 10 units before the move were copied");
  assert.equal(run.lost, 10);
  assert.equal(ANSWER, "old");
  assert.ok(s.revealed && s.done.includes("lose"));
});

test("rust-collections: a slot number survives the same events", () => {
  const s = play(init(), "fresh", "anon", { type: "hold", hold: "index" });
  const run = simulate(s);
  assert.equal(run.moves, 1);
  assert.equal(run.live.counters[0].units, 20);
  assert.equal(run.lost, 0);
  assert.ok(s.done.includes("fixed"));
});

test("rust-collections: with room to spare the bug hides, and rustc refuses all the same", () => {
  let s = play(init(), { type: "room", room: "spare" }, "fresh", "anon");
  assert.equal(simulate(s).moves, 0);
  assert.equal(simulate(s).lost, 0);
  assert.ok(s.done.includes("lucky"));
  assert.equal(s.revealed, false);
  s = play(s, { type: "hold", hold: "checked" });
  assert.equal(simulate(s).compiles, false);
  assert.ok(s.done.includes("strict"));
});

test("rust-collections: a push with nothing after it is not yet the lucky run", () => {
  assert.ok(!play(init(), { type: "room", room: "spare" }, "fresh").done.includes("lucky"));
});

test("rust-collections: capacities follow today's growth rule", () => {
  assert.deepEqual([0, 1, 2, 4, 8].map(grow), [4, 4, 4, 8, 16]);
  const run = simulate(play(init(), { type: "hold", hold: "index" }, "fresh", "fresh", "fresh", "fresh", "fresh"));
  assert.equal(run.moves, 2);
  assert.equal(run.copied, 12);
  assert.equal(run.live.cap, 16);
});

test("rust-collections: entry looks a key up once, known or new", () => {
  const s = play(init(), "fresh", { type: "find", find: "entry" });
  assert.deepEqual(simulate(s).hashes, { contains: 5, get: 3, entry: 2 });
  assert.ok(s.done.includes("hash"));
});

test("rust-collections: all challenges can be met, and limits, undo and reset hold", () => {
  let s = play(init(), "fresh", "anon", { type: "hold", hold: "index" }, { type: "find", find: "entry" }, { type: "room", room: "spare" }, { type: "hold", hold: "raw" }, { type: "hold", hold: "checked" });
  assert.equal(s.done.length, CHALLENGES.length);
  for (let i = 0; i < 20; i++) s = play(s, "known");
  assert.equal(s.events.length, MAX_EVENTS);
  assert.equal(play(s, "undo").events.length, MAX_EVENTS - 1);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
