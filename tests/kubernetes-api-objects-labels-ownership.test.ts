import { test } from "node:test";
import assert from "node:assert/strict";
import { hungPod, hungShare, init, served, step, type Action, type State } from "../src/playgrounds/kubernetes-api-objects-labels-ownership/model.ts";

const run = (...actions: Action[]): State => actions.reduce(step, init());
const bad = hungPod(init())!.name;

test("at the start a third of the payments reach the hung pod", () => {
  assert.equal(hungShare(init()), 33);
});

test("changing app takes the pod out of the Service and the ReplicaSet, and it keeps running", () => {
  const s = run({ type: "label", pod: bad, key: "app" });
  const h = hungPod(s)!;
  assert.equal(h.name, bad);
  assert.equal(h.owned, false);
  assert.equal(served(h), false);
  assert.equal(s.pods.length, 4);
  assert.equal(s.pods.filter((p) => p.owned).length, 3);
  assert.equal(hungShare(s), 0);
  assert.ok(s.found.quarantine);
});

test("removing only pod-template-hash leaves the pod in the Service", () => {
  const s = run({ type: "label", pod: bad, key: "hash" });
  assert.equal(hungPod(s)!.owned, false);
  assert.equal(s.pods.filter(served).length, 4);
  assert.equal(hungShare(s), 25);
  assert.ok(s.found.half && !s.found.quarantine);
});

test("a label that no selector mentions changes nothing", () => {
  const s = run({ type: "label", pod: bad, key: "note" });
  assert.equal(s.pods.length, 3);
  assert.equal(hungShare(s), 33);
  assert.ok(s.found.ignored);
});

test("putting the label back makes the ReplicaSet adopt the pod and delete a surplus one", () => {
  const s = run({ type: "label", pod: bad, key: "app" }, { type: "label", pod: bad, key: "app" });
  assert.equal(s.pods.length, 3);
  assert.ok(hungPod(s)!.owned);
  assert.equal(hungShare(s), 33);
});

test("deleting the pod replaces it and loses the evidence", () => {
  const s = run({ type: "delete", pod: bad });
  assert.equal(hungPod(s), undefined);
  assert.equal(s.pods.length, 3);
});

test("deleting the Deployment removes owned pods only", () => {
  assert.equal(run({ type: "deleteDeployment", orphan: false }).pods.length, 0);
  const s = run({ type: "label", pod: bad, key: "app" }, { type: "deleteDeployment", orphan: false });
  assert.deepEqual(s.pods.map((p) => p.name), [bad]);
  assert.ok(s.found.survivor);
});

test("with orphan the ReplicaSet stays and still replaces pods", () => {
  const s = run({ type: "deleteDeployment", orphan: true }, { type: "delete", pod: bad });
  assert.ok(!s.deployment && s.rs);
  assert.equal(s.pods.length, 3);
});
