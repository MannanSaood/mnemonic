import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, MEMORY_EVENTS, SECONDS, SIZES, START, clock, init, offered, outcome, revealed, simulate, slowSizes, step, verdict, type Action, type Setup, type State } from "../src/playgrounds/concurrency-producer-consumer-backpressure/model.ts";

const T = "concurrency-producer-consumer-backpressure: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sim = (part: Partial<Setup>) => simulate({ ...START, ...part });

test(T + "too slow on average: every length is full in the end, only later", () => {
  assert.deepEqual([500, 2000, 8000].map((z) => sim({ size: z as Setup["size"] }).fullAt), [25, 100, 400]);
  assert.deepEqual([500, 2000, 8000].map((z) => sim({ size: z as Setup["size"] }).dropped), [35500, 34000, 28000]);
  const s = run(init(), { type: "guess", guess: "8000" }, { type: "set", part: { size: 2000 } });
  assert.equal(revealed(s), false);
  const t = run(s, { type: "set", part: { size: 8000 } });
  assert.ok(revealed(t));
  assert.equal(ANSWER, "none");
  assert.deepEqual(slowSizes(t), [500, 2000, 8000]);
});

test(T + "no bound: the process dies after 26 min 39 s with 32,000 events", () => {
  const r = sim({ size: 0 });
  assert.equal(MEMORY_EVENTS, 32000);
  assert.equal(clock(r.crashAt!), "26 min 39 s");
  assert.equal(r.lostInCrash, 32000);
  assert.equal(outcome(r), "crash");
});

test(T + "waiting loses nothing and slows producers to the writer's rate", () => {
  const r = sim({ full: "wait" });
  assert.equal(r.dropped, 0);
  assert.equal(outcome(r), "waits");
  assert.equal(r.written, 100 * SECONDS);
  assert.equal(clock(r.longestWait), "5 min 55 s");
});

test(T + "bursts: a long enough queue loses nothing, a short one makes producers wait or drops", () => {
  let made = 0;
  for (let s = 0; s < 300; s++) made += offered("bursts", s);
  assert.equal(made / 300, 84);
  assert.equal(outcome(sim({ traffic: "bursts", size: 8000 })), "fits");
  assert.equal(Math.max(...sim({ traffic: "bursts", size: 8000 }).queue), 6000);
  assert.equal(sim({ traffic: "bursts", size: 2000 }).dropped, 6 * 4000);
  const w = sim({ traffic: "bursts", size: 2000, full: "wait" });
  assert.equal(w.dropped, 0);
  assert.equal(w.longestWait, 40);
  assert.equal(outcome(sim({ traffic: "bursts", size: 0 })), "fits");
});

test(T + "a faster writer is the cure for steady traffic, with any queue", () => {
  for (const size of SIZES) for (const full of ["wait", "drop"] as const) assert.equal(outcome(sim({ size, full, rate: 130 })), "fits");
});

test(T + "no event is lost from the books", () => {
  for (const traffic of ["bursts", "steady"] as const) for (const size of SIZES) for (const full of ["wait", "drop"] as const) for (const rate of [100, 130] as const) {
    const r = simulate({ traffic, size, full, rate });
    assert.equal(r.made, r.written + r.dropped + r.queue.at(-1)! + r.held.at(-1)!);
    if (size) assert.ok(Math.max(...r.queue) <= size);
    assert.ok(verdict({ traffic, size, full, rate }).text.length > 40);
  }
});

test(T + "a setup is listed once, and reset clears the list", () => {
  const s = run(init(), { type: "set", part: { size: 0 } }, { type: "set", part: { full: "wait" } });
  assert.equal(s.tried.length, 2, "the policy does not matter without a bound");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
