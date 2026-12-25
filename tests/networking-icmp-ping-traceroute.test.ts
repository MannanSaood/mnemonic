import { test } from "node:test";
import assert from "node:assert/strict";
import { bad, fromEnd, fromTop, HOPS, init, report, step, TARGET, traffic, truth, type Action, type Mode, type State } from "../src/playgrounds/networking-icmp-ping-traceroute/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (hop: number, mode: Mode): Action => ({ type: "mode", hop, mode });
const verdict = (s: State) => { const l = report(s.modes); return [fromTop(l), fromEnd(l), truth(s.modes)]; };

test("traceroute: each probe gets one hop further and stops at the target", () => {
  let s = init();
  for (let n = 1; n <= TARGET; n++) { s = step(s, { type: "probe" }); assert.equal(s.ttl, n); }
  assert.equal(step(s, { type: "probe" }).ttl, HOPS.length);
});

test("traceroute: 60 % at hop 3 costs the traffic nothing", () => {
  const s = run(init(), { type: "predict", value: "none" }, { type: "measure" });
  assert.deepEqual(report(s.modes).map((l) => l.loss), [0, 0, 60, 0, 0, 0, 0]);
  assert.deepEqual(traffic(s.modes), { loss: 0, ms: 30 });
  assert.deepEqual(verdict(s), [3, null, null]);
});

test("traceroute: a real loss shows in every later line", () => {
  const s = run(init(), { type: "measure" }, set(5, "loss"));
  assert.deepEqual(report(s.modes).map((l) => l.loss), [0, 0, 60, 0, 30, 30, 30]);
  assert.equal(Math.round(traffic(s.modes).loss), 30);
  assert.deepEqual(verdict(s), [3, 5, 5]);
});

test("traceroute: a target that never answers says nothing about the traffic", () => {
  const s = run(init(), { type: "measure" }, set(7, "silent"));
  const last = report(s.modes).at(-1)!;
  assert.equal(last.loss, 100);
  assert.equal(last.ms, null);
  assert.equal(traffic(s.modes).loss, 0);
  assert.deepEqual(verdict(s), [3, 7, null]);
});

test("traceroute: a slow answer stays in its line, a full link does not", () => {
  const busy = run(init(), set(4, "busy")), queue = run(init(), set(4, "queue"));
  assert.deepEqual(report(busy.modes).map((l) => l.ms), [1, 4, 9, 124, 22, 27, 30]);
  assert.deepEqual(report(queue.modes).map((l) => l.ms), [1, 4, 9, 124, 132, 137, 140]);
  assert.equal(traffic(busy.modes).ms, 30);
  assert.equal(traffic(queue.modes).ms, 140);
  assert.equal(fromEnd(report(busy.modes)), null);
});

test("traceroute: the blind spot, a quiet router right before the trouble", () => {
  const s = run(init(), set(4, "loss"));
  assert.deepEqual(verdict(s), [3, 3, 4]);
});

test("traceroute: losses add up, clean paths have no bad line", () => {
  assert.equal(Math.round(traffic(run(init(), set(2, "loss"), set(6, "loss")).modes).loss), 51);
  assert.equal(report(run(init(), set(3, "ok")).modes).some(bad), false);
});

test("traceroute: the prediction is fixed after measuring, reset clears all", () => {
  const s = run(init(), { type: "measure" }, { type: "predict", value: "sixty" });
  assert.equal(s.prediction, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
