import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_S, WORKERS, busyWith, harm, init, step, waiting,
  type Action, type Guard, type State,
} from "../src/playgrounds/system-design-notification-pipeline/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const secs = (seconds: number): Action => ({ type: "run", seconds });
const sms = (slow: boolean): Action => ({ type: "sms", slow });
const guard = (g: Guard): Action => ({ type: "guard", guard: g });
const kill: Action = { type: "kill" };
const slowMinuteHalf = () => run(init(), sms(true), secs(10), secs(10), secs(10));

test("notifications: with fast providers both designs keep up", () => {
  const s = run(init(), secs(30));
  for (const d of ["shared", "split"] as const) for (const c of ["push", "email", "sms"] as const) assert.equal(waiting(s, d, c).count, 0);
  assert.equal(s.revealed, false);
});

test("notifications: a slow SMS provider makes pushes in a shared queue wait over 20 s (the predict answer)", () => {
  const s = slowMinuteHalf();
  assert.ok(s.revealed);
  const push = waiting(s, "shared", "push").oldest;
  assert.ok(push > 20 && push < 30, `${push}`);
  assert.ok(busyWith(s, "shared", "sms") >= WORKERS - 1, "nearly every worker holds a text");
  assert.equal(waiting(s, "split", "push").count, 0);
  assert.equal(waiting(s, "split", "email").count, 0);
  assert.ok(waiting(s, "split", "sms").oldest > 20, "texts are late in both designs");
});

test("notifications: marking after the call sends some texts twice and loses none", () => {
  const s = run(slowMinuteHalf(), kill, secs(10));
  for (const d of ["shared", "split"] as const) {
    const h = harm(s, d);
    assert.ok(h.twice > 0, d);
    assert.equal(h.never, 0);
    assert.equal(h.open, 0);
  }
});

test("notifications: marking before the call loses some texts and sends none twice", () => {
  const s = run(slowMinuteHalf(), guard("before"), kill, secs(10));
  for (const d of ["shared", "split"] as const) {
    const h = harm(s, d);
    assert.equal(h.twice, 0);
    assert.ok(h.never > 0, d);
  }
});

test("notifications: a key checked by the provider does neither, however often workers stop", () => {
  const s = run(slowMinuteHalf(), guard("key"), kill, secs(1), kill, secs(10), kill, secs(20));
  for (const d of ["shared", "split"] as const) {
    const h = harm(s, d);
    assert.ok(h.cut > 0);
    assert.deepEqual([h.twice, h.never, h.open], [0, 0, 0]);
  }
});

test("notifications: changing the guard replays the same run", () => {
  const steps = [sms(true), secs(30), kill, secs(10)];
  const later = run(init(), ...steps, guard("before")), first = run(init(), guard("before"), ...steps);
  assert.deepEqual(harm(later, "shared"), harm(first, "shared"));
  assert.deepEqual(run(later, guard("after")).lanes, run(init(), ...steps).lanes);
});

test("notifications: when the provider recovers, the shared queue drains", () => {
  const s = run(slowMinuteHalf(), sms(false), secs(50));
  assert.equal(waiting(s, "shared", "push").count, 0);
  assert.equal(waiting(s, "split", "sms").count, 0);
});

test("notifications: predictions lock, time stops at the end, reset restores the start", () => {
  const s = run(init(), { type: "predict", value: "none" }, sms(true), secs(30), { type: "predict", value: "s23" });
  assert.equal(s.prediction, "none");
  assert.equal(run(s, ...Array(30).fill(secs(10))).t, MAX_S * 10);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
