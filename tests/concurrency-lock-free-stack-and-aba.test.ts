import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, MODES, SLOTS, damage, everyOrder, finished, freeList, init, over, revealed, step, type Action, type Mode, type State } from "../src/playgrounds/concurrency-lock-free-stack-and-aba/model.ts";

const T = "concurrency-lock-free-stack-and-aba: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (mode: Mode) => run(init(), { type: "mode", mode });
const A: Action = { type: "step", i: 0 };
const finish = (i: number): Action => ({ type: "run", i });

test(T + "A stalls, B takes two and returns one: A's swap succeeds and frees a slot in use", () => {
  let s = run(init(), A, A, finish(1));
  assert.deepEqual(freeList(s.w), [0, 2, 3]);
  assert.deepEqual(s.w.w[1].using, [1]);
  assert.equal(damage(s.w), null);
  assert.equal(revealed(s), false);
  s = run(s, A);
  assert.equal(s.trace.at(-1)!.kind, "bad");
  assert.deepEqual(damage(s.w), { slot: 1, users: ["B"], free: true });
  assert.equal(ANSWER, "broken");
  assert.ok(revealed(s));
  s = run(s, finish(2));
  assert.deepEqual(damage(s.w)!.users, ["B", "C"]);
  assert.deepEqual(s.runs.plain, { ended: 1, broken: 1 });
});

test(T + "a version makes the same swap fail, and A tries again safely", () => {
  let s = run(at("tag"), A, A, finish(1), A);
  assert.equal(s.trace.at(-1)!.kind, "fail");
  assert.match(s.trace.at(-1)!.text, /version 0 is now 3/);
  assert.equal(s.caught, 1);
  s = run(s, finish(0), finish(2));
  assert.ok(over(s.w));
  assert.equal(damage(s.w), null);
});

test(T + "safe reclamation holds the slot back until A is out of its take", () => {
  let s = run(at("wait"), A, A, finish(1));
  assert.deepEqual(s.w.parked, [0]);
  assert.deepEqual(freeList(s.w), [2, 3]);
  s = run(s, A);
  assert.equal(s.trace.at(-1)!.kind, "fail");
  assert.deepEqual(s.w.parked, []);
  assert.deepEqual(freeList(s.w), [0, 2, 3]);
  s = run(s, finish(0), finish(2));
  assert.equal(damage(s.w), null);
});

test(T + "every order: only the bare slot number breaks", () => {
  const p = everyOrder("plain");
  assert.deepEqual([p.total, p.bad], [3945, 18]);
  assert.equal(everyOrder("tag").bad, 0);
  assert.equal(everyOrder("wait").bad, 0);
});

test(T + "one worker at a time never breaks anything, in any mode or sequence", () => {
  for (const mode of MODES) for (const o of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const s = o.reduce((x, i) => step(x, finish(i)), at(mode));
    assert.ok(over(s.w));
    assert.equal(damage(s.w), null);
    const used = s.w.w.flatMap((t) => t.using);
    assert.equal(new Set([...used, ...freeList(s.w)]).size, SLOTS, "no slot is lost");
  }
});

test(T + "the example replays a broken run, counts once, and reset clears", () => {
  const s = run(init(), { type: "every" }, { type: "every" }, { type: "example" });
  assert.equal(s.rows.length, 1);
  assert.ok(finished(s.w, 1) && damage(s.w));
  assert.equal(s.runs.plain.ended, 0);
  assert.equal(run(at("tag"), { type: "example" }).trace.length, 0);
  assert.ok(finished(s.w, 0));
  assert.equal(run(s, A), s);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
