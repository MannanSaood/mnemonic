import { test } from "node:test";
import assert from "node:assert/strict";
import { TASKS, extra, init, predictRun, revealed, right, step, type Action, type Customer, type State } from "../src/playgrounds/react-effects-synchronise/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("react-effects-synchronise: what cleanup and the list do", () => {
  const visits: Customer[] = ["Tomas", "Lena"];
  assert.deepEqual(predictRun(visits, false, "customer").open, ["Amara", "Tomas", "Lena"]);
  assert.deepEqual(predictRun(visits, true, "customer"), { open: ["Lena"], connects: 3, shown: "Lena" });
  assert.deepEqual(predictRun(visits, true, "none"), { open: ["Amara"], connects: 1, shown: "Lena" });
  assert.equal(predictRun(["letter", "letter", "letter"], true, "missing").connects, 4);
  assert.equal(predictRun(["letter", "letter", "letter"], true, "customer").connects, 1);
  // The number in the lesson: twenty switches leave twenty-one connections.
  assert.equal(predictRun(Array.from({ length: 20 }, (_, i) => (i % 2 ? "Amara" : "Tomas")), false, "customer").open.length, 21);
});

test("react-effects-synchronise: connections pile up without a cleanup", () => {
  let s = go(init(), { type: "predict", value: "one" }, { type: "opened", id: 1, customer: "Amara", typing: false });
  s = go(s, { type: "customer", value: "Tomas" }, { type: "opened", id: 2, customer: "Tomas", typing: false });
  assert.ok(!revealed(s));
  s = go(s, { type: "customer", value: "Lena" }, { type: "opened", id: 3, customer: "Lena", typing: false }, { type: "write" });
  assert.ok(revealed(s) && extra(s) === 2 && s.inbox!.length === 3);
  assert.equal(go(s, { type: "predict", value: "three" }).predict, "one");
});

test("react-effects-synchronise: a full pair keeps one connection, and late reports of the old component are ignored", () => {
  let s = go(init(), { type: "opened", id: 1, customer: "Amara", typing: false }, { type: "cleanup", value: true }, { type: "closed", id: 1 });
  assert.deepEqual([s.open.length, s.log.length], [0, 0]);
  s = go(s, { type: "opened", id: 2, customer: "Amara", typing: false }, { type: "customer", value: "Tomas" }, { type: "closed", id: 2 }, { type: "opened", id: 3, customer: "Tomas", typing: false });
  assert.ok(!s.done.includes("right"));
  s = go(s, { type: "customer", value: "Lena" }, { type: "closed", id: 3 }, { type: "opened", id: 4, customer: "Lena", typing: false });
  assert.deepEqual([s.most, extra(s), s.done], [1, 0, ["right"]]);
});

test("react-effects-synchronise: an empty list stays with the first customer, no list connects while typing", () => {
  let s = go(init(), { type: "deps", value: "none" }, { type: "opened", id: 1, customer: "Amara", typing: false }, { type: "customer", value: "Lena" });
  assert.deepEqual(s.done, ["stale"]);
  s = go(s, { type: "deps", value: "missing" });
  for (let id = 2; id < 7; id++) s = go(s, { type: "opened", id, customer: "Lena", typing: true });
  assert.ok(s.done.includes("storm"));
});

test("react-effects-synchronise: sorting the tasks", () => {
  const s = go(init(), ...TASKS.map((t): Action => ({ type: "answer", id: t.id, kind: t.kind })));
  assert.equal(right(s), TASKS.length);
  assert.equal(new Set(TASKS.map((t) => t.kind)).size, 3);
});
