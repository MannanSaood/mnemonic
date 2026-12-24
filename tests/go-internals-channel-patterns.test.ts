import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, OBJECTS, init, passes, revealed, simulate, step, type Action, type Closer, type Day, type Leave, type Outcome, type State, type Workers } from "../src/playgrounds/go-internals-channel-patterns/model.ts";

const T = "go-internals-channel-patterns: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const sim = (closer: Closer, leave: Leave, day: Day, workers: Workers = 3) => simulate({ closer, leave, workers }, day);
const BAD: Action = { type: "run", day: "bad" }, GOOD: Action = { type: "run", day: "good" };

// What the same 16 programs did on go1.25.1: outcome and goroutines left.
const REAL: [Closer, Leave, Day, Outcome, number][] = [
  ["none", "return", "bad", "leak", 4], ["worker", "return", "bad", "leak", 4], ["reader", "return", "bad", "panic", 0], ["last", "return", "bad", "leak", 5],
  ["none", "cancel", "bad", "clean", 0], ["worker", "cancel", "bad", "panic", 0], ["reader", "cancel", "bad", "panic", 0], ["last", "cancel", "bad", "clean", 0],
  ["none", "return", "good", "hang", 1], ["worker", "return", "good", "panic", 0], ["reader", "return", "good", "hang", 1], ["last", "return", "good", "clean", 0],
  ["none", "cancel", "good", "hang", 1], ["worker", "cancel", "good", "panic", 0], ["reader", "cancel", "good", "hang", 1], ["last", "cancel", "good", "clean", 0],
];

test(T + "the 16 designs end as the real programs did", () => {
  for (const [c, l, day, outcome, stuck] of REAL) {
    const r = sim(c, l, day);
    assert.deepEqual([r.outcome, r.stuck], [outcome, stuck], `${c}/${l}/${day}`);
  }
});

test(T + "with 3 workers exactly one design survives both days", () => {
  const ok = (["none", "worker", "reader", "last"] as Closer[]).flatMap((c) => (["return", "cancel"] as Leave[]).map((l) => [c, l] as const))
    .filter(([c, l]) => sim(c, l, "bad").outcome === "clean" && sim(c, l, "good").outcome === "clean");
  assert.deepEqual(ok, [["last", "cancel"]]);
});

test(T + "leaving early strands the lister, every worker and the closer", () => {
  for (const w of [1, 3, 8] as Workers[]) assert.equal(sim("last", "return", "bad", w).stuck, w + 2);
  assert.equal(ANSWER, "all");
});

test(T + "a single worker may close the channel itself", () => {
  assert.equal(sim("worker", "cancel", "bad", 1).outcome, "clean");
  assert.equal(sim("worker", "cancel", "good", 1).outcome, "clean");
  assert.equal(sim("worker", "cancel", "good", 8).outcome, "panic");
});

test(T + "a healthy day delivers every object once, whatever the worker count", () => {
  for (const w of [1, 3, 8] as Workers[]) assert.equal(sim("last", "cancel", "good", w).got, OBJECTS);
});

test(T + "a corrupt object stops the check early", () => {
  for (const w of [1, 3, 8] as Workers[]) assert.ok(sim("last", "cancel", "bad", w).got < OBJECTS / 2);
});

test(T + "lanes are drawn without gaps, and stuck ones run to the end", () => {
  for (const [c, l, day] of REAL) {
    const r = sim(c, l, day);
    for (const lane of r.lanes) {
      lane.spans.forEach((s, i) => { assert.ok(s.to > s.from); if (i) assert.equal(s.from, lane.spans[i - 1].to); });
      if (lane.fate === "stuck") assert.equal(lane.spans.at(-1)?.to, r.end);
    }
  }
});

test(T + "guided path: predict, leak, crash, hang, fix", () => {
  let s = run(init(), { type: "guess", guess: "workers" }, GOOD);
  assert.equal(revealed(s), false);
  s = run(s, BAD);
  assert.ok(revealed(s));
  assert.equal(s.tried[0].stuck, 5);
  assert.equal(passes(s.tried[0]), false);
  s = run(s, { type: "set", patch: { closer: "none", leave: "cancel" } });
  assert.equal(s.day, null);
  s = run(s, BAD, GOOD);
  assert.deepEqual([s.tried[0].bad, s.tried[0].good], ["clean", "hang"]);
  s = run(s, { type: "set", patch: { closer: "last" } }, BAD, GOOD);
  assert.ok(passes(s.tried[0]));
  assert.equal(s.tried.length, 3);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
