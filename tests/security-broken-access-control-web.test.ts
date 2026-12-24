import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blockedEndpoints, found, goals, init, openEndpoints, step, unpatched,
  type Action, type State,
} from "../src/playgrounds/security-broken-access-control-web/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.sends[s.sends.length - 1];
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const other: Action = { type: "id", id: 312 };

test("bac: with her own expense everything works, so ordinary use shows no fault", () => {
  assert.deepEqual(ids(blockedEndpoints(init())), []);
  for (const endpoint of ["view", "receipt", "edit", "remove"] as const) {
    const x = last(step(init(), { type: "send", endpoint }));
    assert.equal(x.allowed, true);
    assert.equal(x.should, true);
  }
});

test("bac: three of five endpoints answer when they should not", () => {
  assert.deepEqual(ids(openEndpoints(init())), ["receipt", "edit", "approve"]);
  assert.equal(last(run(init(), other, { type: "send", endpoint: "view" })).allowed, false);
  assert.equal(last(run(init(), other, { type: "send", endpoint: "receipt" })).allowed, true);
  assert.match(last(run(init(), other, { type: "send", endpoint: "edit" })).why, /owner_id/);
});

test("bac: she can approve her own expense, which no change of id would show", () => {
  const x = last(step(init(), { type: "send", endpoint: "approve" }));
  assert.equal(x.allowed, true);
  assert.equal(x.should, false);
});

test("bac: the two-account sweep finds all three", () => {
  const s = step(init(), { type: "sweep" });
  assert.equal(s.sends.length, 10);
  assert.deepEqual(ids(found(s)), ["receipt", "edit", "approve"]);
});

test("bac: patching covers what was found and nothing else", () => {
  const one = run(init(), other, { type: "send", endpoint: "receipt" }, { type: "patch" });
  assert.deepEqual(ids(openEndpoints(one)), ["edit", "approve"]);
  assert.deepEqual(ids(unpatched(one)), []);
  const all = run(init(), { type: "sweep" }, { type: "patch" });
  assert.deepEqual(openEndpoints(all), []);
  assert.deepEqual(ids(openEndpoints(step(all, { type: "ship" }))), ["copy", "history"]);
});

test("bac: random ids hold until a link is shared, and never cover her own approval", () => {
  const r = step(init(), { type: "fix", fix: "random" });
  assert.deepEqual(ids(openEndpoints(r)), ["approve"]);
  assert.deepEqual(ids(openEndpoints(step(r, { type: "paste" }))), ["receipt", "edit", "approve"]);
});

test("bac: the gate closes today's holes and refuses next month's routes until each has a rule (the predict answer)", () => {
  const g = run(init(), { type: "fix", fix: "gate" }, { type: "ship" });
  assert.deepEqual(openEndpoints(g), []);
  assert.deepEqual(ids(blockedEndpoints(g)), ["comment", "copy", "history"]);
  const ruled = run(g, ...(["comment", "copy", "history"] as const).map((endpoint): Action => ({ type: "rule", endpoint, rule: "owner" })));
  assert.deepEqual(blockedEndpoints(ruled), []);
  assert.deepEqual(openEndpoints(ruled), []);
  assert.equal(goals(ruled).gate, true);
});

test("bac: the gate cannot tell whether a rule is the right one", () => {
  const g = run(init(), { type: "fix", fix: "gate" }, { type: "ship" }, { type: "rule", endpoint: "history", rule: "signedin" });
  assert.deepEqual(ids(openEndpoints(g)), ["history"]);
});

test("bac: next month's endpoints cannot be called before they ship", () => {
  assert.equal(step(init(), { type: "send", endpoint: "copy" }).sends.length, 0);
  assert.equal(step(init(), { type: "rule", endpoint: "view", rule: "signedin" }).rules.view, undefined);
});

test("bac: the guided scenarios complete every goal", () => {
  const s = run(init(),
    { type: "send", endpoint: "approve" }, other, { type: "send", endpoint: "receipt" }, { type: "sweep" },
    { type: "fix", fix: "random" }, { type: "paste" }, { type: "send", endpoint: "receipt" },
    { type: "patch" }, { type: "ship" }, { type: "send", endpoint: "history" },
    { type: "fix", fix: "gate" },
    { type: "rule", endpoint: "comment", rule: "owner" }, { type: "rule", endpoint: "copy", rule: "owner" }, { type: "rule", endpoint: "history", rule: "owner" });
  assert.deepEqual(goals(s), { other: true, self: true, link: true, month: true, gate: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
