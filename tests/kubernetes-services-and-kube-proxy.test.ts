import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PODS, TOTAL, busiest, connsOn, init, loads, newPods, overloaded, step, type Action, type State } from "../src/playgrounds/kubernetes-services-and-kube-proxy/model.ts";

const act = (s: State, ...as: Action[]) => as.reduce(step, s);
const sum = (s: State) => Math.round([...loads(s).values()].reduce((a, b) => a + b, 0));

test("scenario: with kept connections, three new pods get nothing, however long you wait", () => {
  const before = init();
  const s = act(before, { type: "scale", by: 3 }, { type: "wait", seconds: 60 }, { type: "wait", seconds: 60 });
  assert.equal(s.pods.length, 6);
  assert.deepEqual(newPods(s), { count: 3, load: 0 });
  assert.deepEqual(s.table, before.table);
  assert.equal(busiest(s), busiest(before));
  assert.ok(overloaded(s) > 0 && s.found.newIdle);
});

test("scenario: closing connections after an age limit sends some of them to the new pods", () => {
  const s = act(init(), { type: "mode", mode: "age" }, { type: "scale", by: 3 }, { type: "wait", seconds: 60 });
  assert.ok(newPods(s).load > 0 && s.found.aged);
  assert.equal(sum(s), TOTAL);
});

test("scenario: picking a pod per request is even at once", () => {
  const s = act(init(), { type: "mode", mode: "client" }, { type: "scale", by: 3 });
  assert.equal(overloaded(s), 0);
  assert.equal(busiest(s), TOTAL / 6);
  assert.ok(s.found.perRequest);
});

test("scenario: a pod that stops being ready keeps its open connections and gets no new ones", () => {
  const busy = init().table[0].pod;
  const s = act(init(), { type: "ready", pod: busy });
  assert.equal(connsOn(s, busy), connsOn(init(), busy));
  assert.ok(s.found.unready);
  const aged = act(init(), { type: "mode", mode: "age" }, { type: "ready", pod: busy }, { type: "wait", seconds: 60 }, { type: "wait", seconds: 60 });
  assert.equal(connsOn(aged, busy), 0);
});

test("deleting a pod breaks its connections, and every one is opened again on a pod that exists", () => {
  const s0 = act(init(), { type: "scale", by: 3 });
  const victim = s0.table[0].pod;
  const s = act(s0, { type: "delete", pod: victim });
  assert.equal(s.table.length, 12);
  assert.ok(s.table.every((c) => s.pods.some((p) => p.id === c.pod) && c.pod !== victim));
  assert.equal(s.pods.length, 6);
  const kept = s0.table.filter((c) => c.pod !== victim);
  for (const c of kept) assert.equal(s.table.find((x) => x.id === c.id)!.pod, c.pod);
});

test("bounds, determinism and reset", () => {
  assert.equal(act(init(), { type: "scale", by: 3 }, { type: "scale", by: 3 }).pods.length, MAX_PODS);
  assert.equal(act(init(), { type: "scale", by: -5 }).pods.length, 1);
  assert.equal(act(init(), { type: "scale", by: -1 }).table.length, 12);
  assert.deepEqual(init(), init());
  assert.deepEqual(act(init(), { type: "conns", n: 20 }, { type: "wait", seconds: 10 }, { type: "reset" }), init());
  const none = act(init(), ...[0, 1, 2].map((pod): Action => ({ type: "ready", pod })), { type: "conns", n: 5 });
  assert.equal(none.table.length, 5, "changing the connections starts over with ready pods");
});
