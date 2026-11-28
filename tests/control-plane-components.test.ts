import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EVICT_AFTER, NOT_READY_AFTER, init, live, nextActors, podStatus, serving, step,
  type Action, type State,
} from "../src/playgrounds/control-plane-components/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const rolledOut = () => run(init(), { type: "apply" }, { type: "settle" });

test("control plane: the rollout is a chain of watches, one component at a time", () => {
  let s = run(init(), { type: "apply" });
  assert.deepEqual(nextActors(s), ["deployment"], "only the deployment controller cares about a new Deployment");
  assert.equal(s.pods.length, 0, "kubectl created nothing but the Deployment");

  s = run(s, { type: "guess", who: "scheduler" });
  assert.equal(s.wrong, 1);
  assert.equal(s.rs, null, "a wrong guess changes nothing");

  s = run(s, { type: "guess", who: "kube-apiserver" });
  assert.equal(s.wrong, 2, "the API server never starts work on its own");

  s = run(s, { type: "guess", who: "deployment" });
  assert.equal(s.right, 1);
  assert.deepEqual(s.rs, { replicas: 3 });
  assert.deepEqual(nextActors(s), ["replicaset"]);

  s = run(s, { type: "guess", who: "replicaset" });
  assert.equal(s.pods.length, 3);
  assert.ok(s.pods.every((p) => p.node === null), "the replicaset controller creates pods with no node");
  assert.deepEqual(nextActors(s), ["scheduler"]);

  s = run(s, { type: "guess", who: "scheduler" });
  assert.deepEqual(s.pods.map((p) => p.node), [0, 1, 0]);
  assert.ok(s.pods.every((p) => !p.running), "binding a pod starts nothing");
  assert.deepEqual(nextActors(s), ["kubelet-a", "kubelet-b"], "both kubelets can act at once");

  s = run(s, { type: "guess", who: "kubelet-b" }, { type: "guess", who: "kubelet-a" });
  assert.ok(s.pods.every((p) => p.running && p.ready));
  assert.ok(nextActors(s).includes("endpointslice"));
  assert.ok(nextActors(s).includes("deployment"), "status flows back through the deployment controller");

  s = run(s, { type: "guess", who: "endpointslice" }, { type: "guess", who: "kube-proxy" }, { type: "guess", who: "deployment" });
  assert.equal(s.rules.length, 3);
  assert.equal(s.statusReady, 3);
  assert.deepEqual(nextActors(s), []);
  s = run(s, { type: "guess", who: "nobody" });
  assert.equal(s.right, 9);
  assert.equal(s.found.rollout, true);
  // every step but kube-proxy's was a write through the API server; kubectl wrote once
  assert.equal(s.writes, 1 + 7);
});

test("control plane: with the scheduler stopped, new pods stay Pending", () => {
  let s = run(rolledOut(), { type: "toggle", what: "scheduler" }, { type: "scale", delta: 2 }, { type: "settle" });
  assert.equal(s.rs!.replicas, 5);
  const pending = s.pods.filter((p) => podStatus(s, p) === "Pending");
  assert.equal(pending.length, 2);
  assert.equal(serving(s), 3, "the old pods keep serving");
  assert.equal(s.found.pending, true);
  s = run(s, { type: "guess", who: "nobody" });
  assert.equal(s.right, 1, "nobody can act: the scheduler holds the next step");
  s = run(s, { type: "toggle", what: "scheduler" }, { type: "settle" });
  assert.equal(live(s).filter((p) => p.running).length, 5);
  assert.equal(s.rules.length, 5);
});

test("control plane: with the controller-manager stopped, scaling only changes the spec", () => {
  let s = run(rolledOut(), { type: "toggle", what: "cm" }, { type: "scale", delta: 2 }, { type: "settle" });
  assert.equal(s.replicas, 5);
  assert.equal(s.rs!.replicas, 3, "no deployment controller, so the ReplicaSet never hears");
  assert.equal(live(s).length, 3);
  assert.equal(s.found.cmScale, true);
  s = run(s, { type: "guess", who: "deployment" });
  assert.equal(s.wrong, 1);
  assert.match(s.log[0].text, /stopped/);
  s = run(s, { type: "toggle", what: "cm" }, { type: "settle" });
  assert.equal(live(s).length, 5);
  assert.equal(s.statusReady, 5);
});

test("control plane: a dead kubelet means NotReady at 50 s and eviction 300 s later", () => {
  let s = run(rolledOut(), { type: "toggle", what: "kubelet-b" });
  const onB = s.pods.find((p) => p.node === 1)!.name;
  s = run(s, { type: "wait", seconds: NOT_READY_AFTER - 1 });
  assert.equal(s.nodes[1].status, "Ready", "one missed heartbeat is not a dead node");
  assert.equal(serving(s), 3);
  s = run(s, { type: "wait", seconds: 1 });
  assert.equal(s.nodes[1].status, "Unknown");
  assert.equal(s.rules.length, 2, "its pod leaves the Service when marked not ready");
  assert.ok(s.pods.find((p) => p.name === onB)!.running, "its containers are still running");
  s = run(s, { type: "wait", seconds: EVICT_AFTER - 1 });
  assert.equal(s.pods.find((p) => p.name === onB)!.deleting, false, "the toleration has not run out yet");
  assert.equal(live(s).length, 3);
  s = run(s, { type: "wait", seconds: 1 });
  const old = s.pods.find((p) => p.name === onB)!;
  assert.equal(podStatus(s, old), "Terminating", "evicted, but no kubelet is left to confirm");
  assert.equal(old.running, true);
  assert.equal(live(s).length, 3);
  assert.ok(live(s).every((p) => p.node === 0), "the replacement avoids the tainted node");
  assert.equal(s.rules.length, 3);
  assert.equal(s.evictedAt, NOT_READY_AFTER + EVICT_AFTER);
  assert.equal(s.found.evict, true);
  s = run(s, { type: "toggle", what: "kubelet-b" }, { type: "settle" });
  assert.equal(s.pods.some((p) => p.name === onB), false, "the kubelet finishes the deletion when it returns");
  assert.equal(s.nodes[1].status, "Ready");
});

test("control plane: without etcd quorum, writes fail and traffic keeps flowing", () => {
  let s = run(rolledOut(), { type: "toggle", what: "quorum" }, { type: "scale", delta: 2 });
  assert.equal(s.replicas, 3, "the scale was rejected");
  assert.equal(s.failed, 1);
  assert.equal(serving(s), 3);
  assert.equal(s.found.quorum, true);
  s = run(s, { type: "wait", seconds: 120 });
  assert.equal(serving(s), 3, "the data plane does not need the control plane");
  s = run(s, { type: "toggle", what: "quorum" }, { type: "scale", delta: 2 }, { type: "settle" });
  assert.equal(s.rules.length, 5);
});

test("control plane: a kubelet that dies during the etcd outage is not evicted until writes work", () => {
  let s = run(rolledOut(), { type: "toggle", what: "quorum" }, { type: "toggle", what: "kubelet-b" }, { type: "wait", seconds: 400 });
  assert.equal(s.nodes[1].status, "Ready", "the node lifecycle controller cannot write the taint");
  assert.ok(s.failed > 0);
  s = run(s, { type: "toggle", what: "quorum" }, { type: "wait", seconds: 1 });
  assert.equal(s.nodes[1].status, "Unknown");
});

test("control plane: apply needs quorum, and reset restores the start", () => {
  const s = run(init(), { type: "toggle", what: "quorum" }, { type: "apply" });
  assert.equal(s.applied, false);
  assert.equal(s.failed, 1);
  assert.deepEqual(step(rolledOut(), { type: "reset" }), init());
});
