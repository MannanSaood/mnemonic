import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CORES, HOLD, PAUSE, USES, init, isRun, perUse, revealed, simulate, step, type Action, type State } from "../src/playgrounds/concurrency-queue-locks/model.ts";

const T = "concurrency-queue-locks: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "a shared word gets slower with each core, a queue does not", () => {
  assert.deepEqual(CORES.map((c) => perUse("word", c - 1)), [15, 31, 127]);
  assert.deepEqual(CORES.map((c) => perUse("queue", c - 1)), [12, 12, 12]);
  const gain = perUse("word", 63) / perUse("queue", 63);
  assert.ok(gain > 9 && gain < 12 && ANSWER === "ten");
});
test(T + "the queue is fair", () => {
  assert.equal(simulate({ cores: 64, kind: "queue", pause: false }).longest, 63 * (HOLD + 2));
  assert.ok(simulate({ cores: 64, kind: "word", pause: false }).longest > 10_000);
});
test(T + "a paused waiter stops the queue and not the shared word", () => {
  for (const cores of CORES) {
    const calm = simulate({ cores, kind: "queue", pause: false }), paused = simulate({ cores, kind: "queue", pause: true });
    assert.equal(paused.standstill, PAUSE);
    assert.equal(paused.time, calm.time + PAUSE);
    assert.equal(simulate({ cores, kind: "word", pause: true }).time, perUse("word", cores - 1) * USES);
  }
});
test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "same" }, { type: "run" });
  assert.ok(isRun(s) && !revealed(s));
  s = play(s, { type: "kind", kind: "queue" }, { type: "run" });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", guess: "ten" }).guess, "same");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
