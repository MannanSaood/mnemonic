import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, N, ROUNDS, STARVE, find, init, revealed, simulate, step, total, type Action, type Choice, type Hold, type Pause, type Policy, type State } from "../src/playgrounds/go-internals-mutex-internals/model.ts";

const T = "go-internals-mutex-internals: ";
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const at = (hold: Hold, pause: Pause, p: Policy) => simulate({ hold, pause }, p);
const hand = (c: Choice[]) => simulate({ hold: 100, pause: 1 }, c, Infinity);

test(T + "by hand: always open lets one goroutine keep the lock past 1 ms", () => {
  const r = hand(Array<Choice>(ROUNDS).fill("open"));
  assert.deepEqual(r.turns, [13, 0, 0, 0]);
  assert.ok(r.worst > STARVE);
});

test(T + "by hand: always handing over shares the turns and costs little when turns are long", () => {
  const open = hand(Array<Choice>(ROUNDS).fill("open"));
  const r = hand(Array<Choice>(ROUNDS).fill("hand"));
  assert.deepEqual(r.turns, [4, 3, 3, 3]);
  assert.ok(r.worst < 400);
  assert.ok(r.at < open.at * 1.05);
});

test(T + "every decision leaves somebody at the front of the queue", () => {
  for (let i = 0; i < 2 ** 8; i++) {
    const c = Array.from({ length: 8 }, (_, b): Choice => (i & (1 << b) ? "hand" : "open"));
    for (let k = 0; k <= 8; k++) assert.ok(hand(c.slice(0, k)).queue.length > 0);
  }
});

test(T + "short turns: strict order gives fewer than half the turns", () => {
  const open = at(2, 1, "open"), given = at(2, 1, "hand");
  assert.equal(total(open), 3334);
  assert.equal(total(given), 1429);
  assert.equal(ANSWER, "half");
  assert.ok(open.worst > 9000);
  assert.ok(given.worst < 30);
});

test(T + "Go's rule keeps nearly all the turns and bounds the wait near 1 ms", () => {
  const go = at(2, 1, "go");
  assert.ok(total(go) > 0.97 * total(at(2, 1, "open")));
  assert.ok(go.worst > STARVE && go.worst < 1.1 * STARVE);
  assert.ok(Math.min(...go.turns) > 0);
  assert.equal(go.handed, 36);
});

test(T + "a 10 µs pause makes the open lock fair, and Go never hands over", () => {
  const open = at(2, 10, "open"), go = at(2, 10, "go");
  assert.ok(Math.max(...open.turns) - Math.min(...open.turns) <= 1);
  assert.equal(go.handed, 0);
  assert.ok(go.worst < 20);
});

test(T + "one holder at a time, whatever the rule", () => {
  for (const p of ["open", "hand", "go"] as Policy[]) for (const h of [2, 20, 100] as Hold[]) for (const w of [1, 10] as Pause[]) {
    const { spans } = at(h, w, p);
    for (let i = 1; i < spans.length; i++) assert.ok(spans[i].from >= spans[i - 1].to);
    assert.equal(new Set(spans.map((s) => s.who)).size <= N, true);
  }
});

test(T + "the playground: prediction is revealed by the two extreme rules, and runs are kept once", () => {
  let s = run(init(), { type: "guess", guess: "same" }, { type: "run", policy: "open" });
  assert.equal(revealed(s), false);
  s = run(s, { type: "run", policy: "hand" }, { type: "run", policy: "go" }, { type: "run", policy: "go" });
  assert.ok(revealed(s));
  assert.equal(s.runs.length, 3);
  assert.equal(run(s, { type: "guess", guess: "half" }).guess, "same");
  assert.equal(find(s, "go")?.handed, 36);
  for (let i = 0; i < 20; i++) s = step(s, { type: "choose", choice: "open" });
  assert.equal(s.choices.length, ROUNDS);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
