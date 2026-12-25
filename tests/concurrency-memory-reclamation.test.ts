import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, init, isRun, revealed, simulate, step, type Action, type State } from "../src/playgrounds/concurrency-memory-reclamation/model.ts";

const T = "concurrency-memory-reclamation: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "freeing at once keeps nothing and breaks searches", () => {
  const r = simulate({ rule: "now", stuck: false });
  assert.deepEqual([r.peak, r.crashes], [0, 89]);
});
test(T + "hazard pointers and epochs never free too early", () => {
  for (const rule of ["hazard", "epoch"] as const) for (const stuck of [false, true]) assert.equal(simulate({ rule, stuck }).crashes, 0);
  assert.equal(simulate({ rule: "hazard", stuck: false }).peak, 3);
  assert.equal(simulate({ rule: "epoch", stuck: false }).peak, 3);
});
test(T + "one stuck search keeps one index, or all since it began", () => {
  assert.equal(simulate({ rule: "hazard", stuck: true }).peak, 4);
  const e = simulate({ rule: "epoch", stuck: true });
  assert.equal(e.peak, 49);
  assert.equal(e.peak, e.replaced - e.stuckOn + 1);
  assert.equal(ANSWER, "all");
});
test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "few" }, { type: "run" });
  assert.ok(isRun(s) && !revealed(s));
  s = play(s, { type: "rule", rule: "epoch" }, { type: "stuck", stuck: true }, { type: "run" });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", guess: "all" }).guess, "few");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
