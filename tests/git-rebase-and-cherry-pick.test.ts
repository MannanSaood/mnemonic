import { test } from "node:test";
import assert from "node:assert/strict";
import { doubled, init, live, step, type Action, type State } from "../src/playgrounds/git-rebase-and-cherry-pick/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const push = (how: "plain" | "force" | "lease"): Action => ({ type: "push", how });

test("rebase: copies are made and the originals stay", () => {
  const s = run(init(), { type: "rebase" });
  assert.deepEqual(Object.keys(s.commits).filter((c) => c.startsWith("F")), ["F1", "F2", "F1'", "F2'"]);
  assert.deepEqual(s.commits["F1'"].parents, ["C3"]);
  assert.equal(run(s, push("plain")).ok, false);
  assert.equal(run(s, push("plain")).server, "F2");
});

test("rebase: a colleague who pulls has both versions", () => {
  const s = run(init(), { type: "rebase" }, push("lease"), { type: "samPull" });
  assert.equal(s.server, "F2'");
  assert.deepEqual(doubled(s, s.sam), ["F1", "F2"]);
});

test("rebase: --force drops a colleague's commit, the lease refuses", () => {
  const start = run(init(), { type: "samPush" }, { type: "rebase" });
  const forced = run(start, push("force"));
  assert.equal(forced.lostOnServer, "S1");
  const lease = run(start, push("lease"));
  assert.equal(lease.server, "S1");
  assert.match(lease.note, /stale info/);
});

test("rebase: on a private branch the old commits drop out of sight and nobody is hurt", () => {
  const s = run(init(), { type: "alone" }, { type: "rebase" }, push("lease"));
  assert.equal(s.sam, null);
  assert.equal(live(s).has("F1"), false);
  assert.ok(s.ok);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
