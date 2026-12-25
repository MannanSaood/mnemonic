import { test } from "node:test";
import assert from "node:assert/strict";
import { counts, init, step, type Action, type State, type Who } from "../src/playgrounds/git-remotes-and-sync/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const act = (type: "commit" | "push" | "fetch", who: Who): Action => ({ type, who });
const both = () => run(init(), act("commit", "ana"), act("push", "ana"), act("commit", "you"));

test("remotes: a push by Ana moves the server and not your memory", () => {
  const s = run(init(), act("commit", "ana"), act("push", "ana"));
  assert.equal(s.server, "A1");
  assert.equal(s.you.memory, "C2");
  assert.ok(s.stale);
  assert.deepEqual(counts(s, "you"), { ahead: 0, behind: 0, really: 1 });
});

test("remotes: your push is refused, fetch changes the memory only", () => {
  let s = run(both(), act("push", "you"));
  assert.equal(s.refused, 1);
  assert.equal(s.server, "A1");
  s = run(s, act("fetch", "you"));
  assert.deepEqual(s.you, { main: "Y1", memory: "A1" });
  assert.deepEqual(counts(s, "you"), { ahead: 1, behind: 1, really: 1 });
});

test("remotes: pull merges, pull --rebase copies, and both can be pushed", () => {
  const m = run(both(), { type: "pull", who: "you", how: "merge" }, act("push", "you"));
  assert.deepEqual(m.commits.M1.parents, ["Y1", "A1"]);
  assert.equal(m.server, "M1");
  const r = run(both(), { type: "pull", who: "you", how: "rebase" }, act("push", "you"));
  assert.deepEqual(r.commits["Y1'"].parents, ["A1"]);
  assert.equal(r.server, "Y1'");
  assert.equal(r.merges, 0);
});

test("remotes: with nothing of her own Ana moves forward; reset", () => {
  const s = run(init(), act("commit", "you"), act("push", "you"), { type: "pull", who: "ana", how: "merge" });
  assert.equal(s.ana.main, "Y1");
  assert.equal(s.merges, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
