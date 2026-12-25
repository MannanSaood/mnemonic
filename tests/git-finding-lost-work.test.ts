import { test } from "node:test";
import assert from "node:assert/strict";
import { init, revealed, saved, step, type Action, type State } from "../src/playgrounds/git-finding-lost-work/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const reset: Action = { type: "hardReset" }, rescue: Action = { type: "rescue" };

test("lost work: the reflog line before the reset brings all three commits back", () => {
  const s = run(init(), reset);
  assert.equal(saved(s).commits, 0);
  assert.equal(saved(run(s, rescue)).commits, 0, "HEAD@{0} is where main is now");
  assert.equal(s.log[1].id, "C5");
  assert.equal(saved(run(s, { type: "pick", at: 1 }, rescue)).commits, 3);
});

test("lost work: staged text is found, the file never added is gone", () => {
  const s = run(init(), reset, { type: "pick", at: 1 }, rescue, { type: "fsck" });
  assert.equal(s.staged, "back");
  assert.equal(s.edited, "gone");
  assert.ok(revealed(s));
});

test("lost work: a stash first saves everything", () => {
  const s = run(init(), { type: "stash" }, reset, { type: "pick", at: 1 }, rescue, { type: "pop" });
  assert.deepEqual(saved(s), { commits: 3, lostForGood: 0, files: 2 });
});

test("lost work: after 40 days a clean-up removes what no name reaches, unless it was rescued", () => {
  const s = run(init(), reset, { type: "wait", days: 40 }, { type: "gc" });
  assert.equal(saved(s).lostForGood, 3);
  assert.deepEqual(s.log.map((e) => e.id), ["C2", "C2"]);
  const safe = run(init(), reset, { type: "pick", at: 1 }, rescue, { type: "wait", days: 40 }, { type: "gc" });
  assert.equal(saved(safe).lostForGood, 0);
  const early = run(init(), reset, { type: "gc" });
  assert.equal(saved(early).lostForGood, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
