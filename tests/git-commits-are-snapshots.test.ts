import { test } from "node:test";
import assert from "node:assert/strict";
import { diff, dirty, init, revealed, sha1, snapshot, step, totals, type Action, type State } from "../src/playgrounds/git-commits-are-snapshots/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const edit = (key: "pay" | "readme" | "http", by: 1 | -1 = 1): Action => ({ type: "edit", key, by });
const commit: Action = { type: "commit" };

test("snapshots: ids are the ones real Git gives (recorded from git 2.53)", () => {
  assert.equal(sha1(new TextEncoder().encode("abc")), "a9993e364706816aba3e25717850c26c9cd0d89d");
  const objects = {};
  const files: Record<string, string> = { "config/pay.yaml": "retries: 3\n", "config/http.yaml": "timeout: 5s\n", "README.md": "Billing service\n" };
  const first = snapshot(objects, files, null, "Add service settings");
  assert.equal(first.id, "78751b9d1de1701a8079767205fcc183b53855c5");
  files["config/pay.yaml"] = "retries: 5\n";
  const second = snapshot(objects, files, first.id, "Retry five times");
  assert.equal(second.rows.find((r) => r.path === "config/")!.id, "26d3736d5e6f20852f57fc3f71f277d9e1a56748");
  assert.equal(second.rows.find((r) => r.path === "/")!.id, "def7722aff402cf53e16ff8782e8452031c130a2");
  assert.equal(second.id.slice(0, 7), "f61a429");
});

test("snapshots: one changed line gives four new objects and shares six", () => {
  assert.equal(init().commits[0].fresh.length, 10);
  const s = run(init(), edit("pay"), commit);
  assert.equal(s.commits[1].fresh.length, 4);
  assert.equal(s.commits[1].rows.length - 4, 6);
  assert.deepEqual(totals(s), { stored: 14, ifCopied: 20 });
  assert.ok(revealed(s));
});

test("snapshots: going back to the old content adds only a commit", () => {
  const s = run(init(), edit("pay"), commit, edit("pay", -1), commit);
  assert.equal(s.commits[2].fresh.length, 1);
  assert.notEqual(s.commits[2].id, s.commits[0].id);
});

test("snapshots: a rename stores no content and is worked out from the ids", () => {
  const s = run(init(), { type: "rename" }, commit);
  assert.equal(s.commits[1].fresh.length, 3);
  assert.deepEqual(diff(s.commits[0].rows, s.commits[1].rows), [{ path: "config/payments.yaml", how: "renamed", from: "config/pay.yaml" }]);
  const both = run(init(), { type: "rename" }, edit("pay"), commit);
  assert.deepEqual(diff(both.commits[0].rows, both.commits[1].rows).map((d) => d.how), ["added", "removed"]);
});

test("snapshots: nothing to commit, reset", () => {
  assert.equal(dirty(init()), false);
  assert.equal(run(init(), commit).commits.length, 1);
  assert.deepEqual(run(init(), edit("http"), commit, { type: "reset" }), init());
});
