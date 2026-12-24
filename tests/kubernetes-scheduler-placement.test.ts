import { test } from "node:test";
import assert from "node:assert/strict";
import { NODES, empty, filter, init, score, step, totals, type Action, type Pod, type State } from "../src/playgrounds/kubernetes-scheduler-placement/model.ts";

const act = (s: State, ...as: Action[]) => as.reduce(step, s);
const pod = (p: Partial<Pod> = {}): Pod => ({ name: "p", cpu: 1000, mem: 1024, useCpu: 0, tolerates: false, ...p });

test("filter: requests against what is not requested; use plays no part", () => {
  const v = empty()[0];
  assert.deepEqual(filter(NODES[0], { ...v, reqCpu: 3000 }, pod()), []);
  assert.deepEqual(filter(NODES[0], { ...v, reqCpu: 3001 }, pod()), ["Insufficient cpu"]);
  assert.deepEqual(filter(NODES[0], { ...v, useCpu: 4000 }, pod()), []);
  assert.deepEqual(filter(NODES[3], v, pod()), ["node(s) had untolerated taint(s)"]);
});

test("score: an empty node wins when spreading, a fuller one when packing", () => {
  const v = empty()[0], busy = { ...v, reqCpu: 2000, reqMem: 8192 };
  assert.ok(score(NODES[0], v, pod(), "spread").room > score(NODES[0], busy, pod(), "spread").room);
  assert.ok(score(NODES[0], v, pod(), "pack").room < score(NODES[0], busy, pod(), "pack").room);
  assert.equal(score(NODES[0], v, pod({ cpu: 2000, mem: 8192 }), "spread").balance, 100);
});

test("scenario: a cluster at 25% use refuses a 2 CPU pod, with 3 CPUs left in total", () => {
  const t = totals(init().views, false);
  assert.deepEqual([t.use / t.cap, t.req / t.cap, t.free, t.largest], [0.25, 0.75, 3000, 1000]);
  const s = act(init(), { type: "launch", guess: null });
  assert.equal(s.last!.node, null);
  assert.equal(s.last!.message, "0/4 nodes are available: 1 node(s) had untolerated taint(s), 3 Insufficient cpu.");
  assert.ok(s.found.idleRefusal && s.found.sumEnough);
  assert.equal(s.right, 1);
});

test("scenario: with requests at 2x real use the same pod fits", () => {
  const s = act(init(), { type: "settings", patch: { pad: 2 } }, { type: "launch", guess: 0 });
  assert.equal(s.last!.node, 0);
  assert.ok(s.found.rightsize && !s.found.pack);
});

test("scenario: packing leaves one large gap, so the pod fits at 3x requests", () => {
  const s = act(init(), { type: "settings", patch: { strategy: "pack" } }, { type: "launch", guess: 0 });
  assert.equal(s.unplaced, 0);
  assert.equal(s.last!.node, 2);
  assert.equal(s.right, 0);
  assert.equal(totals(init().views, false).free, s.last!.before.free, "the total left is the same");
  assert.ok(s.last!.before.largest > 2000);
  assert.ok(s.found.pack);
});

test("scenario: a toleration lets the pod onto the tainted node", () => {
  const s = act(init(), { type: "ask", patch: { tolerates: true } }, { type: "launch", guess: 3 });
  assert.equal(NODES[s.last!.node!].name, "gpu-1");
  assert.ok(s.found.taint);
});

test("memory alone can refuse a pod, and clear removes the launched ones", () => {
  const s = act(init(), { type: "ask", patch: { cpu: 250, mem: 8192 } }, { type: "launch", guess: 0 });
  assert.match(s.last!.message!, /3 Insufficient memory/);
  const placed = act(init(), { type: "ask", patch: { cpu: 500 } }, { type: "launch", guess: 0 });
  assert.equal(placed.views[0].pods.length, 4);
  assert.deepEqual(act(placed, { type: "clear" }).views, init().views);
  assert.deepEqual(act(placed, { type: "reset" }), init());
});
