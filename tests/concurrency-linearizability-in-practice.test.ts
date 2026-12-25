import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, allTraces, check, goodPairs, init, pairs, revealed, solved, staleRead, step, type Action, type State } from "../src/playgrounds/concurrency-linearizability-in-practice/model.ts";

const T = "concurrency-linearizability-in-practice: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const mark = (put: number, get: number): Action[] => [{ type: "mark", op: "put", line: put }, { type: "mark", op: "get", line: get }, { type: "check" }];

test(T + "exactly one pair explains the store with versions", () => {
  assert.equal(allTraces("version").length, 210);
  assert.deepEqual(goodPairs("version"), [{ put: 1, get: 0 }]);
  assert.ok(check("version", { put: 0, get: 0 }).bad > 0);
});
test(T + "no pair explains the store with a cache", () => {
  assert.equal(allTraces("cache").length, 534);
  assert.deepEqual(goodPairs("cache"), []);
  assert.equal(Math.min(...pairs("cache").map((p) => check("cache", p).bad)), 6);
  assert.equal(ANSWER, "none");
});
test(T + "the cache lets a read start after the confirmation and get the old price", () => {
  const r = check("cache", { put: 0, get: 1 });
  assert.equal(r.stale, 2);
  const read = staleRead(r.example!)!;
  assert.ok(read.from > r.example!.calls[0].to && read.result === "old");
  assert.ok(allTraces("version").every((t) => !staleRead(t)));
});
test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "one" }, ...mark(0, 0));
  assert.ok(s.checked && !solved(s));
  s = play(s, ...mark(1, 0));
  assert.ok(solved(s) && !revealed(s));
  s = play(s, { type: "design", design: "cache" }, ...mark(0, 0), ...mark(0, 1), ...mark(1, 1));
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", guess: "none" }).guess, "one");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
