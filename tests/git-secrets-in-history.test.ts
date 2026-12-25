import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, comesBack, init, step, timeline, useful, type Action, type State, type StepId } from "../src/playgrounds/git-secrets-in-history/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const add = (...ids: StepId[]): Action[] => ids.map((id) => ({ type: "add", id }));

test("secrets: without a new key, nothing ends the danger", () => {
  assert.equal(useful(run(init(), ...add("delete", "rewrite", "tell", "logs"))), null);
});

test("secrets: replacing first beats cleaning first by the length of the clean-up", () => {
  const first = useful(run(init(), ...add("replace", "rewrite")))!, last = useful(run(init(), ...add("rewrite", "replace")))!;
  assert.equal(first, 5);
  assert.equal(last - first, 60);
});

test("secrets: a rewrite comes undone if nobody was told", () => {
  assert.ok(comesBack(run(init(), ...add("replace", "rewrite", "tell"))));
  assert.ok(!comesBack(run(init(), ...add("replace", "tell", "rewrite"))));
  assert.ok(!comesBack(run(init(), ...add("replace"))));
});

test("secrets: a slow replacement counts, a late scanner finds nothing; undo and reset", () => {
  const s = run(init(), ...add("replace"), { type: "swap", value: 120 });
  assert.equal(useful(s), 115);
  assert.equal(useful(run(init(), ...add("replace"), { type: "scan", value: 60 })), 0);
  assert.equal(clock(timeline(s)[0].to), "16:05");
  assert.equal(run(s, { type: "undo" }).order.length, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
