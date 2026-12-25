import { test } from "node:test";
import assert from "node:assert/strict";
import { forgotOwn, init, revealed, simulate, step, type Action, type Rules, type State } from "../src/playgrounds/react-server-state-is-a-cache/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const base: Rules = { store: "shared", stale: 0, focus: false, invalidate: false, poll: false };
const cost = (r: Partial<Rules>, sentAt = 80) => { const x = simulate({ ...base, ...r }, sentAt); return [x.requests.length, x.wrong, x.disagree]; };

test("react-server-state-is-a-cache: separate copies disagree, one entry never does", () => {
  assert.deepEqual(cost({ store: "copies" }), [4, 170, 90]);
  for (const stale of [0, 30, Infinity]) assert.equal(cost({ stale })[2], 0);
});

test("react-server-state-is-a-cache: the numbers in the lesson", () => {
  assert.deepEqual(cost({ stale: 30, focus: true, invalidate: true }), [4, 60, 0]);
  assert.deepEqual(cost({ stale: Infinity }), [1, 240, 0]);
  assert.deepEqual(cost({ stale: 30, poll: true }), [8, 30, 0]);
});

test("react-server-state-is-a-cache: invalidation shows the own change at once", () => {
  assert.ok(forgotOwn(simulate({ ...base, stale: 60 }, 80)) > 0);
  assert.equal(forgotOwn(simulate({ ...base, stale: Infinity, invalidate: true }, 80)), 0);
});

test("react-server-state-is-a-cache: playing the challenges", () => {
  let s = go(init(), { type: "predict", value: "old" });
  assert.ok(!revealed(s));
  s = go(s, { type: "play" });
  assert.deepEqual(s.done, ["disagree"]);
  s = go(s, { type: "rules", value: { store: "shared", stale: Infinity } });
  assert.ok(s.done.includes("cheap") && !s.done.includes("own"));
  s = go(s, { type: "rules", value: { stale: 30, invalidate: true, focus: true } });
  assert.deepEqual(new Set(s.done), new Set(["disagree", "cheap", "own", "good"]));
});
