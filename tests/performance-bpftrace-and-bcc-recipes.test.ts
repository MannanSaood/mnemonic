import { test } from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, bucket, hist, init, revealed, run, script, solved, step, type Action, type State } from "../src/playgrounds/performance-bpftrace-and-bcc-recipes/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("recipes: each question has exactly one key that gets every pair right", () => {
  const best = QUESTIONS.map((q) => (["none", "tid", "event"] as const).filter((k) => run(q.id, k).right === 3));
  assert.deepEqual(best, [["tid"], ["event"], ["event"]]);
});

test("recipes: disk requests keyed by thread give two wrong times, one missing, no error", () => {
  const r = run("disk", "tid");
  assert.deepEqual([r.right, r.wrong, r.missing, r.refused], [0, 2, 1, false]);
  assert.deepEqual(r.measured, [1, 23]);
  assert.deepEqual(r.truth, [2, 22, 22]);
  assert.deepEqual(run("disk", "event").measured, r.truth);
});

test("recipes: one shared slot breaks as soon as two overlap", () => {
  const r = run("syscall", "none");
  assert.deepEqual([r.right, r.wrong, r.missing], [1, 1, 1]);
  assert.deepEqual(r.measured, [2, 1]);
});

test("recipes: the exit of a system call has no fd, so that script is refused", () => {
  const r = run("syscall", "event");
  assert.ok(r.refused);
  assert.equal(r.measured.length, 0);
});

test("recipes: run queue waits need the woken thread, called pid and then next_pid", () => {
  assert.deepEqual(run("runq", "tid").measured, [1, 18]);
  assert.deepEqual(run("runq", "event").measured, [1, 20, 21]);
  assert.match(script("runq", "event")[0], /@start\[args\.pid\]/);
  assert.match(script("runq", "event")[1], /@start\[args\.next_pid\]/);
});

test("recipes: buckets are powers of two", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 7, 8, 16, 28].map(bucket), [0, 1, 2, 2, 3, 3, 4, 5, 5]);
  assert.deepEqual(hist([2, 22, 22]), [0, 0, 1, 0, 0, 2]);
});

test("recipes: the prediction opens on disk with tid, and the three keys solve it", () => {
  let s = play(init(), { type: "guess", value: "right" });
  assert.deepEqual(solved(s), ["syscall"]);
  s = play(s, { type: "question", id: "disk" }, { type: "guess", value: "wrong" });
  assert.ok(revealed(s));
  assert.equal(s.guess, "right");
  s = play(s, { type: "key", key: "event" }, { type: "question", id: "runq" });
  assert.deepEqual(solved(s), ["syscall", "disk", "runq"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
