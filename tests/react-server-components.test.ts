import { test } from "node:test";
import assert from "node:assert/strict";
import { bundle, crossing, init, leaked, responds, revealed, sentText, step, type Action, type Setup, type State } from "../src/playgrounds/react-server-components/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const base: Setup = { marked: [], children: false, user: "record" };

test("react-server-components: without a mark nothing is sent and nothing responds", () => {
  assert.deepEqual([bundle(base), sentText(base), responds(base)], [0, "", []]);
});

test("react-server-components: a mark at the top pulls in what it imports, children stay out", () => {
  const top: Setup = { ...base, marked: ["shop"] };
  assert.equal(bundle(top), 93);
  assert.equal(bundle({ ...top, children: true }), 3);
  assert.deepEqual(leaked({ ...top, children: true }), []);
  assert.deepEqual(crossing({ ...top, marked: ["shop", "account"] }).length, 1);
});

test("react-server-components: the whole record crosses although only the name is shown", () => {
  const s: Setup = { ...base, marked: ["account"] };
  assert.deepEqual(leaked(s), ["phone", "riskScore", "note"]);
  assert.deepEqual(leaked({ ...s, user: "name" }), []);
});

test("react-server-components: playing the challenges", () => {
  let s = go(init(), { type: "mark", id: "shop" });
  assert.ok(revealed(s));
  assert.deepEqual(s.done, ["leak", "all"]);
  s = go(s, { type: "mark", id: "shop" }, { type: "user", value: "name" }, { type: "mark", id: "account" });
  assert.ok(s.done.includes("small") && !s.done.includes("good"));
  s = go(s, { type: "mark", id: "buy" }, { type: "mark", id: "shop" });
  assert.ok(!s.done.includes("good"));
  s = go(s, { type: "children", value: true });
  assert.deepEqual([s.done.length, bundle(s.setup)], [4, 10]);
});
