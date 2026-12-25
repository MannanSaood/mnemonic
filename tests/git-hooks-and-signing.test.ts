import { test } from "node:test";
import assert from "node:assert/strict";
import { caught, hookSeconds, init, judge, skipped, step, type Action, type State } from "../src/playgrounds/git-hooks-and-signing/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("signing: posing as Ana passes the first two rules and not the third", () => {
  assert.ok(judge("Ana", false, "name").passed);
  assert.ok(!judge("Ana", false, "good").passed);
  assert.ok(judge("Ana", true, "good").passed);
  assert.ok(!judge("Ana", true, "match").passed);
  assert.ok(judge("Ben", true, "match").passed);
});

test("hooks: a slow check switches off the quick ones in the same hook", () => {
  const quick = run(init(), { type: "place", id: "secrets", value: "hook" });
  assert.equal(caught(quick, "secrets"), "machine");
  const slow = run(quick, { type: "place", id: "tests", value: "hook" });
  assert.equal(hookSeconds(slow), 76);
  assert.ok(skipped(slow));
  assert.equal(caught(slow, "secrets"), "nobody");
  assert.equal(caught(run(slow, { type: "place", id: "secrets", value: "both" }), "secrets"), "server");
});

test("signing: commits are listed, the prediction opens, reset", () => {
  const s = run(init(), { type: "commit" }, { type: "name", value: "Ana" }, { type: "commit" });
  assert.deepEqual(s.commits.map((c) => c.posed), [true, false]);
  assert.ok(s.tried);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
