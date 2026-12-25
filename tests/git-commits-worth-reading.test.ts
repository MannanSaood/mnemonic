import { test } from "node:test";
import assert from "node:assert/strict";
import { PARTS, commitsOf, init, revertCost, step, tidy, type Action, type Idea, type State } from "../src/playgrounds/git-commits-worth-reading/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const put = (s: State, id: string, box: number): State => (s.box[id] === box ? s : put(step(s, { type: "move", id }), id, box));
const BOX: Record<Idea, number> = { timeout: 1, rename: 2, report: 3, format: 4 };

test("commits: in one commit a revert undoes every other change as well", () => {
  const c = revertCost(init());
  assert.equal(c.commits, 1);
  assert.equal(c.extra.length, PARTS.filter((p) => p.idea !== "timeout").length);
});

test("commits: one idea each makes the revert exact", () => {
  const s = PARTS.reduce((acc, p) => put(acc, p.id, BOX[p.idea]), init());
  assert.ok(tidy(s));
  assert.deepEqual(revertCost(s), { commits: 1, extra: [] });
});

test("commits: a fix apart from its test needs two reverts, a rename apart from its callers does not build", () => {
  const s = put(put(init(), "p6", 2), "p3", 3);
  assert.equal(revertCost(s).commits, 2);
  assert.deepEqual(commitsOf(s).filter((c) => c.broken).map((c) => c.box), [1]);
  assert.deepEqual(run(s, { type: "revert" }, { type: "reset" }), init());
});
