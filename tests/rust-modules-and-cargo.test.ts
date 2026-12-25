import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CHALLENGES, accepts, builds, init, picked, reachable, refusal, step, type Action, type State } from "../src/playgrounds/rust-modules-and-cargo/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const publish: Action = { type: "publish" };

test("rust-modules-and-cargo: an open internal function breaks the builds without a lock file", () => {
  const s = play(init(), publish);
  assert.deepEqual(builds(s).map((b) => [b.version, b.ok]), [["1.4.0", true], ["1.4.1", false], ["1.4.1", false]]);
  assert.equal(ANSWER, "some");
  assert.ok(s.revealed && s.done.includes("surprise"));
});

test("rust-modules-and-cargo: closing either the module or the function hides it", () => {
  for (const a of [{ type: "door", door: "mod" }, { type: "vis", vis: "crate" }] as Action[]) {
    const s = play(init(), a, publish);
    assert.equal(reachable(s), false);
    assert.match(refusal(s)!, /E0603/);
    assert.equal(s.releases[0].broken, 0);
    assert.ok(s.done.includes("hidden"));
  }
  assert.equal(refusal(init()), null);
});

test("rust-modules-and-cargo: a private function stops the library's own client", () => {
  const s = play(init(), { type: "vis", vis: "private" }, publish);
  assert.equal(s.shown, "refused");
  assert.equal(s.releases.length, 0, "nothing was published");
  assert.ok(s.done.includes("closed"));
});

test("rust-modules-and-cargo: a change to charge breaks 1.x users, and a new major version reaches nobody", () => {
  let s = play(init(), { type: "change", change: "charge" }, { type: "door", door: "mod" }, publish);
  assert.equal(s.releases[0].broken, 2);
  s = play(s, { type: "version", version: "2.0.0" }, publish);
  assert.equal(s.releases[1].broken, 0);
  assert.ok(s.done.includes("major"));
});

test("rust-modules-and-cargo: the requirement 1.4 accepts minors and stops at the next major", () => {
  assert.deepEqual(["1.3.9", "1.4.0", "1.5.0", "2.0.0"].map(accepts), [false, true, true, false]);
  assert.equal(picked("updated", "2.0.0"), "1.4.0");
  assert.equal(picked("locked", "1.5.0"), "1.4.0");
});

test("rust-modules-and-cargo: a new method breaks nobody", () => {
  assert.equal(play(init(), { type: "change", change: "refund" }, { type: "version", version: "1.5.0" }, publish).releases[0].broken, 0);
});

test("rust-modules-and-cargo: every challenge can be met, and reset clears", () => {
  const s = play(init(), publish, { type: "vis", vis: "private" }, publish, { type: "vis", vis: "crate" }, publish, { type: "change", change: "charge" }, { type: "version", version: "2.0.0" }, publish);
  assert.equal(s.done.length, CHALLENGES.length);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
