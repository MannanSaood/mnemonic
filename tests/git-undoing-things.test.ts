import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCIDENTS, COMMANDS, init, outcome, revealed, run, score, step, tree, type Cmd } from "../src/playgrounds/git-undoing-things/model.ts";

const acc = (id: string) => ACCIDENTS.find((a) => a.id === id)!;

test("undo: each accident has exactly one fitting command", () => {
  assert.equal(ACCIDENTS.length, 8);
  for (const a of ACCIDENTS) assert.deepEqual(COMMANDS.filter((c) => outcome(a, c.cmd).ok).map((c) => c.cmd), [a.right], a.id);
});

test("undo: reset modes move the branch equally and take one, two or three versions along", () => {
  const r = acc("early").start, [soft, mixed, hard] = (["soft", "mixed", "hard"] as Cmd[]).map((c) => run(r, c, null));
  for (const x of [soft, mixed, hard]) assert.equal(x.commits.length, 1);
  assert.deepEqual(soft.index, r.index);
  assert.deepEqual(mixed.index, ["billing"]);
  assert.deepEqual(mixed.files, r.files);
  assert.deepEqual(hard.files, ["billing"]);
});

test("undo: hard destroys work no commit had; reset on a shared commit rewrites it; revert does not", () => {
  assert.deepEqual(outcome(acc("forgot"), "hard").lost, ["test"]);
  assert.deepEqual(outcome(acc("staged"), "hard").lost, ["fee", "notes"]);
  assert.equal(outcome(acc("pushed"), "hard").rewrote, true);
  const ok = outcome(acc("pushed"), "revert");
  assert.equal(ok.rewrote, false);
  assert.deepEqual(tree(ok.after), ["billing"]);
  assert.equal(ok.after.commits.length, 3);
});

test("undo: score and reveal", () => {
  let s = step(init(), { type: "open", at: 3 });
  s = step(step(s, { type: "try", cmd: "hard" }), { type: "try", cmd: "mixed" });
  assert.ok(revealed(s));
  assert.equal(score(s).solved, 1);
  assert.equal(score(s).first, 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
