import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MONTH_MIN, allowedMinutes, challengeDone, copiesDown, evaluate, init, minutesText, step,
  type Action, type State,
} from "../src/playgrounds/availability-math/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const near = (a: number, b: number, eps: number, msg = "") => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

// The path from the lesson's "after" code: two soft calls, two providers, a replica.
const fixed = (s: State) => run(s,
  { type: "mode", id: "recs", mode: "fallback" },
  { type: "mode", id: "inventory", mode: "fallback" },
  { type: "copies", id: "payments", copies: 2 },
  { type: "copies", id: "db", copies: 2 });

test("availability-math: allowed downtime per 30 days", () => {
  assert.equal(MONTH_MIN, 43_200);
  near(allowedMinutes(0.999), 43.2, 1e-9);
  near(allowedMinutes(0.9999), 4.32, 1e-9);
  near(allowedMinutes(0.99999) * 60, 25.92, 1e-6);
});

test("availability-math: series multiplies; the default path is down about 6 hours, worse than its worst part", () => {
  const r = evaluate(init());
  const expected = 0.9995 * 0.9999 * 0.999 * 0.995 * 0.999 * 0.999;
  near(r.availability, expected, 1e-12);
  near(r.downMin, 370.5, 0.1);
  assert.ok(r.downMin > allowedMinutes(0.995), "worse than the 99.5% part alone (3.6 h)");
  assert.equal(r.worst.id, "recs");
  assert.equal(r.degradedMin, 0);
});

test("availability-math: three 99.9% dependencies in series come to about 99.7%", () => {
  near(0.999 ** 3, 0.997003, 1e-9);
});

test("availability-math: adding fraud scoring as a hard dependency costs about 43 more minutes", () => {
  const before = evaluate(init());
  const after = evaluate(run(init(), { type: "add", id: "fraud" }));
  near(after.downMin - before.downMin, 42.9, 0.3);
  assert.equal(after.hard, before.hard + 1);
});

test("availability-math: parallel copies use 1 - (1 - a)^n when independent", () => {
  near(copiesDown(0.99, 2, false), 0.0001, 1e-12); // two 99% replicas: 99.99%
  near(copiesDown(0.999, 3, false), 1e-9, 1e-15);
  near(copiesDown(0.999, 1, true), 0.001, 1e-12); // one copy is just itself
});

test("availability-math: a shared failure domain erases most of the replica's gain", () => {
  const shared = 1 - copiesDown(0.99, 2, true);
  assert.ok(shared < 0.996 && shared > 0.994, `shared pair ${shared}`); // about 99.5%, not 99.99%
  // each copy alone is still 99%: the model keeps single-copy availability fixed
  near(copiesDown(0.99, 1, true), 0.01, 1e-12);
});

test("availability-math: fallbacks, a second provider and a replica meet 99.9% without changing any service", () => {
  const s = fixed(init());
  const r = evaluate(s);
  near(r.availability, 0.99940, 0.00001);
  assert.ok(r.meets);
  near(r.downMin, 26, 0.2);
  assert.ok(r.degradedMin > 250, "the fallbacks still serve degraded answers");
  assert.equal(r.worst.id, "checkout");
  assert.ok(challengeDone(s, "meet"));
});

test("availability-math: adding fraud scoring behind a fallback costs no failed minutes", () => {
  const s = fixed(init());
  const withFraud = run(s, { type: "add", id: "fraud" }, { type: "mode", id: "fraud", mode: "fallback" });
  near(evaluate(withFraud).downMin, evaluate(s).downMin, 1e-6);
});

test("availability-math: putting the database replica in the primary's zone misses 99.9% again", () => {
  const s = run(fixed(init()), { type: "shared", id: "db" });
  const r = evaluate(s);
  assert.ok(!r.meets);
  near(r.availability, 0.99890, 0.00002);
  assert.ok(challengeDone(s, "shared"));
});

test("availability-math: without timeouts, hangs never reach the fallback", () => {
  const s = run(fixed(init()), { type: "timeouts" });
  const r = evaluate(s);
  assert.ok(!r.meets);
  near(r.downMin, 155.5, 0.5);
  assert.ok(challengeDone(s, "timeouts"));
});

test("availability-math: 99.99% is out of reach because checkout's own code is 99.95%", () => {
  let s = run(fixed(init()), { type: "mode", id: "auth", mode: "fallback" }, { type: "target", target: 0.9999 });
  s = run(s, { type: "copies", id: "payments", copies: 3 }, { type: "copies", id: "db", copies: 3 });
  const r = evaluate(s);
  assert.ok(!r.meets);
  near(r.availability, 0.9995, 0.00001);
  assert.ok(challengeDone(s, "ceiling"));
});

test("availability-math: hard-only parts cannot get a fallback, core parts cannot be removed, copies stay 1..3", () => {
  const s = init();
  assert.equal(step(s, { type: "mode", id: "payments", mode: "fallback" }), s);
  assert.equal(step(s, { type: "remove", id: "db" }), s);
  assert.equal(step(s, { type: "copies", id: "recs", copies: 2 }), s);
  const many = run(s, { type: "copies", id: "db", copies: 9 });
  assert.equal(many.deps.find((d) => d.id === "db")!.copies, 3);
  const added = run(s, { type: "add", id: "tax" }, { type: "remove", id: "tax" });
  assert.equal(added.deps.length, s.deps.length);
  assert.deepEqual(step(added, { type: "reset" }), init());
});

test("availability-math: downtime formatting", () => {
  assert.equal(minutesText(370.5), "6 h 11 min");
  assert.equal(minutesText(43.2), "43 min");
  assert.equal(minutesText(4.32), "4.3 min");
  assert.equal(minutesText(0.432), "26 s");
});
