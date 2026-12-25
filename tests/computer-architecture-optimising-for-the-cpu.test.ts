import { test } from "node:test";
import assert from "node:assert/strict";
import { SIZES, compare, execute, found, init, measure, step, type Action, type State } from "../src/playgrounds/computer-architecture-optimising-for-the-cpu/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const run: Action = { type: "run" };

test("may the compiler: apart, both programs give the same total", () => {
  assert.equal(execute("memory", null).result, 41);
  assert.equal(execute("register", null).result, 41);
});

test("may the compiler: overlap changes the answer", () => {
  assert.equal(execute("memory", 2).result, 31);
  assert.equal(execute("register", 2).result, 23);
});

test("may the compiler: overlap is harmless only in the first cell", () => {
  const same = SIZES.map((_, i) => i).filter((i) => execute("memory", i).result === execute("register", i).result);
  assert.deepEqual(same, [0]);
});

test("may the compiler: a local is fast and always means what it returns", () => {
  for (const at of [null, 0, 1, 2, 3, 4, 5]) assert.ok(measure(at, "local").ok);
  assert.equal(measure(null, "nothing").cycles, 42);
  assert.equal(measure(null, "local").cycles, 12);
});

test("may the compiler: a false promise returns a wrong total", () => {
  assert.ok(measure(null, "promise").ok);
  const r = measure(2, "promise");
  assert.deepEqual([r.ok, r.result, r.meant], [false, 23, 31]);
});

test("may the compiler: guided scenarios", () => {
  let s = play(init(), run);
  assert.equal(compare(s), null);
  s = play(s, { type: "place", at: 2 }, run);
  assert.ok(found(s).differ);
  s = play(s, { type: "place", at: 0 }, run);
  assert.ok(found(s).harmless);
  s = play(s, { type: "tell", value: "local" }, run);
  assert.ok(found(s).fast && compare(s)?.clash);
  s = play(s, { type: "place", at: 2 }, { type: "tell", value: "promise" }, run);
  assert.ok(found(s).broken);
  assert.deepEqual(step(s, { type: "place", at: 9 }), s);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
