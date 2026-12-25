import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, LINES, VERSIONS, compare, init, run, step, type Action, type LineId, type State, type Version } from "../src/playgrounds/python-sequence-protocol/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const go = (line: LineId, version: Version): Action[] => [{ type: "version", version }, { type: "line", line }, { type: "run" }];
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);

test("python-sequence-protocol: scenario, -1 arrives as -1 and the class as written fails", () => {
  const s = play(init(), { type: "guess", guess: "nine" }, { type: "run" });
  assert.ok(s.revealed);
  assert.deepEqual(s.last!.keys, ["-1"]);
  assert.equal(s.last!.ok, false);
  assert.ok(!met(s, "both"));
  assert.ok(met(play(s, ...go("last", "list")), "both"));
});

test("python-sequence-protocol: scenario, a list slice loads three pages and a view loads one", () => {
  let s = play(init(), ...go("first", "list"));
  assert.deepEqual(s.last!.pages, [0, 1, 2]);
  assert.equal(compare(s), null);
  s = play(s, ...go("first", "view"));
  assert.deepEqual(s.last!.pages, [0]);
  assert.deepEqual(s.last!.keys, ["slice(1, 9, None)", "0"]);
  assert.deepEqual(compare(s), { list: 3, view: 1, keys: 3 });
  assert.ok(met(s, "one"));
  assert.deepEqual(run("slice", "view").pages, []);
});

test("python-sequence-protocol: scenario, loops, in and reversed work in every version", () => {
  for (const v of VERSIONS) {
    assert.ok(run("loop", v).ok);
    assert.equal(run("loop", v).keys.length, 11);
    assert.deepEqual(run("in", v).keys, ["0", "1", "2", "3", "4", "5"]);
    assert.deepEqual(run("in", v).pages, [0, 1]);
    assert.deepEqual(run("reversed", v).keys, ["9"]);
    assert.deepEqual(run("reversed", v).pages, [2]);
  }
  assert.ok(met(play(init(), ...go("loop", "naive")), "free"));
});

test("python-sequence-protocol: past the end, only the range knows without loading", () => {
  assert.deepEqual(VERSIONS.map((v) => run("past", v).pages), [[2], [2], []]);
  for (const v of VERSIONS) assert.match(run("past", v).result, /IndexError/);
});

test("python-sequence-protocol: runs are counted once, and reset clears", () => {
  let s = play(init(), ...go("in", "view"), { type: "run" });
  assert.equal(s.runs.length, 1);
  assert.equal(s.revealed, false);
  s = play(s, { type: "line", line: "past" });
  assert.equal(s.last, null);
  assert.deepEqual(play(s, { type: "reset" }), init());
  for (const l of LINES) for (const v of VERSIONS) assert.ok(run(l.id, v).keys.length > 0);
});
