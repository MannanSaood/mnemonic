import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMANDS, answer, init, size, step, type Action, type State } from "../src/playgrounds/git-large-repositories/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const repo = init().repo;

test("large: a partial clone is close to a shallow one and far from a full one", () => {
  assert.ok(size(repo, "full") > 4 * size(repo, "partial"));
  assert.equal(size(repo, "partial") - size(repo, "shallow"), repo.commits / 1000);
  assert.ok(size(repo, "sparse") < size(repo, "partial"));
});

test("large: more versions of a large file only make the full clone grow", () => {
  const more = { ...repo, versions: 100 };
  assert.equal(size(more, "full") - size(repo, "full"), 70 * repo.big);
  assert.equal(size(more, "partial"), size(repo, "partial"));
});

test("large: the history commands work in a partial clone and not in a shallow one", () => {
  const ok = (k: "full" | "shallow" | "partial") => COMMANDS.filter((c) => answer(k, c.id).state === "ok").length;
  assert.deepEqual([ok("full"), ok("shallow"), ok("partial")], [4, 0, 3]);
});

test("large: the prediction opens after a blame in the shallow clone; reset", () => {
  const s = run(init(), { type: "run", command: "blame" });
  assert.equal(s.blamedShallow, false);
  const t = run(s, { type: "kind", value: "shallow" }, { type: "run", command: "blame" });
  assert.ok(t.blamedShallow);
  assert.deepEqual(run(t, { type: "reset" }), init());
});
