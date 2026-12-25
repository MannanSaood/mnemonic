import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GOALS, PARALLEL, RESULTS, SERIAL, VOLUMES,
  alarm, alarmCorrect, correct, init, met, revealed, right, simulate, step,
  type Action, type State,
} from "../src/playgrounds/performance-disk-io-latency/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, eps = 0.02) => assert.ok(Math.abs(a - b) <= eps * Math.abs(b), `${a} is not close to ${b}`);

test("disk: search is always busy and every request is fast", () => {
  const r = RESULTS.search;
  assert.ok(r.busy > 0.999);
  near(r.await, 2);
  near(r.depth, 6);
  assert.ok(r.strip.every((s) => s.waiting === 0));
});

test("disk: orders is 40% busy and writes take about 100 ms", () => {
  const r = RESULTS.orders;
  near(r.busy, 0.4);
  near(r.await, 102.5);
  near(r.worst, 200);
  near(r.depth, 8.2);
});

test("disk: the same load spread evenly has the same busy number and no wait", () => {
  const r = simulate(SERIAL, { rate: 80, bursts: 0 });
  near(r.busy, RESULTS.orders.busy);
  near(r.await, 5);
});

test("disk: mean in flight is rate times await, Little's law", () => {
  for (const [d, rate, bursts] of [[SERIAL, 180, 1], [PARALLEL, 7000, 4], [SERIAL, 40, 0]] as const) {
    const r = simulate(d, { rate, bursts });
    near(r.depth, (rate / 1000) * r.await, 1e-9);
  }
});

test("disk: the busy alarm gets one of four right, await and waiter get all", () => {
  assert.deepEqual(VOLUMES.map((v) => [v.id, alarm(v), right(v)]), [
    ["search", "page", "sleep"], ["orders", "sleep", "page"], ["logs", "page", "sleep"], ["reports", "page", "page"],
  ]);
  assert.equal(alarmCorrect(), 1);
  const s = run(init(), ...VOLUMES.flatMap((v): Action[] => [{ type: "open", id: v.id }, { type: "call", id: v.id, value: right(v) }]));
  assert.equal(correct(s), 4);
});

test("disk: logs has the longest queue and nobody in it", () => {
  assert.ok(RESULTS.logs.await > RESULTS.orders.await);
  near(RESULTS.logs.busy, 0.9);
  near(RESULTS.logs.await, 452.5);
  near(RESULTS.reports.busy, 0.98);
});

test("disk: every challenge can be built, and the default disk builds none", () => {
  assert.deepEqual(met(init().lab), []);
  let s = run(init(), { type: "lab", patch: { arrive: "burst" } });
  assert.deepEqual(s.goals, ["idleHurts"]);
  s = run(s, { type: "lab", patch: { waiter: "nobody" } }, { type: "lab", patch: { disk: "many", arrive: "even", waiter: "customer" } });
  assert.deepEqual([...s.goals].sort(), GOALS.map((g) => g.id).sort());
});

test("disk: calls need a look first, the prediction locks, reset clears", () => {
  let s = run(init(), { type: "call", id: "orders", value: "page" });
  assert.deepEqual(s.calls, {});
  s = run(s, { type: "guess", value: "5" }, { type: "open", id: "orders" }, { type: "guess", value: "100" });
  assert.ok(revealed(s));
  assert.equal(s.guess, "5");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
