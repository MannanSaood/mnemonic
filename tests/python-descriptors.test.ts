import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, STORED, init, revealed, step, stopOf, totalCalls, type Action, type Entry, type State,
} from "../src/playgrounds/python-descriptors/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const read: Action = { type: "read" };
const to = (entry: Entry): Action => ({ type: "entry", entry });

test("python-descriptors: scenario, a property ignores the value in the instance dict", () => {
  const s = play(init(), { type: "guess", guess: "stored" }, read, read, read);
  assert.ok(revealed(s) && met(s, "ignored"));
  assert.deepEqual(s.tally.property, { reads: 3, calls: 3 });
  assert.equal(s.dict, STORED);
  assert.equal(s.log[0].stop, "data");
  assert.notEqual(s.log[0].result, String(STORED));
});

test("python-descriptors: scenario, the same dict wins over a cached_property", () => {
  const s = play(init(), read, to("cached"), read);
  assert.deepEqual([s.log[0].stop, s.log[0].result, s.tally.cached.calls], ["dict", "500", 0]);
});

test("python-descriptors: scenario, a cached_property computes once and del clears it", () => {
  let s = play(init(), to("cached"), { type: "delete" }, read, read, read);
  assert.deepEqual(s.tally.cached, { reads: 3, calls: 1 });
  assert.equal(s.dict, 812);
  assert.ok(met(s, "once"));
  s = play(s, { type: "delete" }, read);
  assert.equal(s.tally.cached.calls, 2);
  assert.equal(s.dict, 813);
});

test("python-descriptors: scenario, an instance value hides a method", () => {
  let s = play(init(), to("method"), { type: "delete" }, read);
  assert.match(s.log[0].result, /bound method/);
  assert.equal(totalCalls(s), 0);
  s = play(s, { type: "assign" }, read);
  assert.equal(s.log[0].result, "500");
  assert.ok(met(s, "hidden"));
});

test("python-descriptors: assignment and deletion ask the class first", () => {
  const s = play(init(), { type: "assign" });
  assert.match(s.log[0].result, /has no setter/);
  assert.match(play(s, { type: "delete" }).log[0].result, /has no deleter/);
  assert.equal(play(s, to("value"), { type: "delete" }, read).log[0].result, "0");
  assert.equal(play(s, to("none"), { type: "delete" }, { type: "delete" }).log[0].ok, false);
});

test("python-descriptors: the lookup order for every combination", () => {
  const stops = (dict: number | null) => (["property", "cached", "method", "value", "none"] as const).map((e) => stopOf(e, dict));
  assert.deepEqual(stops(500), ["data", "dict", "dict", "dict", "dict"]);
  assert.deepEqual(stops(null), ["data", "class", "class", "class", "error"]);
});

test("python-descriptors: writing to vars() never fails, and reset restores", () => {
  const s = play(init(), to("none"), { type: "delete" }, read, { type: "stash" }, read);
  assert.deepEqual(s.log.map((e) => e.ok), [true, true, false, true]);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
