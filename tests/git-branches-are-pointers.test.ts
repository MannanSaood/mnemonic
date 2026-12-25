import { test } from "node:test";
import assert from "node:assert/strict";
import { headCommit, init, live, step, type Action, type State } from "../src/playgrounds/git-branches-are-pointers/model.ts";
import { addCommit, between, isAncestor } from "../src/playgrounds/git-branches-are-pointers/graph.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("branches: a new branch stays, the current one moves", () => {
  const s = run(init(), { type: "branch" }, { type: "commit" });
  assert.deepEqual(s.branches, { main: "C3", fix: "C2" });
  assert.deepEqual(s.split, { moved: "main", stayed: "fix" });
});

test("branches: a commit on a detached HEAD is lost from sight and comes back with a name", () => {
  let s = run(init(), { type: "pick", id: "C1" }, { type: "detach" }, { type: "commit" });
  assert.equal(headCommit(s), "C3");
  assert.equal(s.branches.main, "C2");
  assert.ok(live(s).has("C3"), "HEAD itself still leads to it");
  s = run(s, { type: "switch", branch: "main" });
  assert.equal(live(s).has("C3"), false);
  assert.equal(s.lost, "C3");
  assert.ok(s.commits.C3, "the commit is still stored");
  s = run(s, { type: "pick", id: "C3" }, { type: "branch" });
  assert.equal(s.rescued, "C3");
  assert.equal(s.branches.fix, "C3");
});

test("branches: deleting a name keeps the commits; you cannot delete the branch you are on", () => {
  const s = run(init(), { type: "branch" }, { type: "switch", branch: "fix" }, { type: "commit" }, { type: "delete", branch: "fix" });
  assert.equal(s.branches.fix, "C3");
  const t = run(s, { type: "switch", branch: "main" }, { type: "delete", branch: "fix" });
  assert.equal(t.lost, "C3");
  assert.ok(t.commits.C3);
  assert.deepEqual(run(t, { type: "reset" }), init());
});

test("graph: ancestors, ranges and lanes", () => {
  let c = addCommit({}, "a", []);
  c = addCommit(c, "b", ["a"]); c = addCommit(c, "f", ["a"]); c = addCommit(c, "m", ["b", "f"]);
  assert.equal(c.f.lane, 1);
  assert.ok(isAncestor(c, "f", "m"));
  assert.deepEqual(between(c, "b", "m"), ["f", "m"]);
});
