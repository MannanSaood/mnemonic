import { test } from "node:test";
import assert from "node:assert/strict";
import { atOnce, byHand, done, init, step, type Action, type State } from "../src/playgrounds/git-stacked-changes/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const HAND: Action[] = [{ type: "amend" }, { type: "rebase", branch: "code" }, { type: "rebase", branch: "screen" }, { type: "push", branch: "table" }, { type: "push", branch: "code" }, { type: "push", branch: "screen" }];

test("stack: after an amend the others stand on the old commit", () => {
  const s = run(init(), { type: "amend" });
  assert.equal(s.local.table, "T2");
  assert.deepEqual(s.commits[s.local.code].parents, ["T1"]);
  assert.equal(done(s), false);
});

test("stack: by hand it takes seven commands, in the right order", () => {
  const s = run(init(), ...HAND);
  assert.ok(done(s));
  assert.equal(s.typed.length, byHand(3, 1));
  const wrong = run(init(), { type: "amend" }, { type: "rebase", branch: "screen" });
  assert.equal(wrong.local.screen, "S1");
  assert.ok(!wrong.ok);
});

test("stack: --update-refs gives the same result in three", () => {
  const s = run(init(), { type: "once" }, { type: "pushAll" });
  assert.ok(done(s));
  assert.equal(s.typed.length, atOnce(1));
  assert.deepEqual(s.server, run(init(), ...HAND).server);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
