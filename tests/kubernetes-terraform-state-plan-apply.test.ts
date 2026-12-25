import { test } from "node:test";
import assert from "node:assert/strict";
import { changes, init, makePlan, step, untracked, type Action, type State } from "../src/playgrounds/kubernetes-terraform-state-plan-apply/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());
const verbs = (s: State) => Object.fromEntries(makePlan(s).map((c) => [c.name, c.verb]));

test("at the start the plan is empty", () => assert.equal(changes(makePlan(init())).length, 0));

test("without the state, the plan creates everything that is already there", () => {
  const s = play({ type: "loseAndPlan" });
  assert.deepEqual(s.plan?.map((c) => c.verb), ["create", "create", "create"]);
  const t = step(s, { type: "apply" });
  assert.equal(t.cloud.filter((o) => o.name === "worker").length, 2);
  assert.deepEqual(t.log.map((l) => l.ok), [false, false, false]);
  assert.equal(t.cloud.length, 4);
  assert.deepEqual(untracked(t).map((o) => o.id), ["i-01", "sg-02", "db-03"]);
  assert.ok(t.found.doubled && !t.dataLost);
});

test("importing the three objects repairs the state without touching the cloud", () => {
  const before = init().cloud;
  const s = play({ type: "lose" }, { type: "import", name: "worker" }, { type: "import", name: "https" }, { type: "import", name: "ledger" }, { type: "plan" });
  assert.deepEqual(s.cloud, before);
  assert.equal(changes(s.plan!).length, 0);
  assert.ok(s.found.adopted);
});

test("an edit by hand is shown and taken back, unless the configuration follows", () => {
  const s = play({ type: "hand", name: "https" });
  assert.equal(verbs(s).https, "update");
  const t = step(s, { type: "apply" });
  assert.equal(t.cloud.find((o) => o.name === "https")?.value, "office");
  assert.ok(t.found.reverted);
  const u = [{ type: "config", name: "https", value: "everybody" }, { type: "plan" }].reduce((x, a) => step(x, a as Action), s);
  assert.ok(u.found.kept);
});

test("an object made by hand is never mentioned", () => {
  const s = play({ type: "extra" }, { type: "plan" });
  assert.equal(changes(s.plan!).length, 0);
  assert.equal(untracked(s).length, 1);
  assert.ok(s.found.silent);
});

test("encrypting the database replaces it, and its data is gone", () => {
  const s = play({ type: "config", name: "ledger", value: "yes" });
  assert.equal(verbs(s).ledger, "replace");
  const t = step(s, { type: "apply" });
  assert.ok(t.dataLost);
  assert.equal(changes(makePlan(t)).length, 0);
});

test("removing a block destroys the object only if the state knows it", () => {
  const s = play({ type: "config", name: "ledger", value: null });
  assert.equal(verbs(s).ledger, "destroy");
  const t = play({ type: "lose" }, { type: "config", name: "ledger", value: null });
  assert.equal(verbs(t).ledger, undefined);
  assert.equal(step(t, { type: "apply" }).cloud.some((o) => o.id === "db-03"), true);
});

test("a second apply finds nothing to do", () => {
  const s = play({ type: "config", name: "worker", value: "large" }, { type: "apply" }, { type: "apply" });
  assert.deepEqual(s.log, [{ text: "no changes", ok: true }]);
});
