import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, init, simulate, step, sweep, type Action, type Config, type State } from "../src/playgrounds/reliability-handling-overload/model.ts";

const cfg = (c: Partial<Config> = {}): Config => ({ policy: "all", exports: 140, reject: "cheap", throttle: false, ...c });
const end = (c: Partial<Config>) => simulate(cfg(c)).end;
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

test("overload: below capacity every policy serves everyone", () => {
  for (const policy of ["all", "full", "priority"] as const) near(end({ policy, exports: 20 }).goodput, 80);
});

test("overload: accepting everything past capacity serves nobody, at full CPU", () => {
  const r = simulate(cfg());
  near(r.end.goodput, 0, 0.01);
  near(r.end.late, 100);
  near(r.seconds[5].good.reduce((a, b) => a + b, 0), 100);
  assert.ok(r.seconds[9].good.reduce((a, b) => a + b, 0) < 10, "collapse takes about four seconds");
  assert.ok(end({ exports: 60 }).goodput < 1, "20% over capacity is enough");
});

test("overload: a short queue keeps goodput flat but refuses payments and exports alike", () => {
  const e = end({ policy: "full" });
  assert.ok(e.goodput > 95);
  near(e.payments, 20, 1);
  assert.ok(e.wait < 1);
});

test("overload: priorities keep every payment while goodput stays flat", () => {
  for (const p of sweep(cfg({ policy: "priority" }))) {
    near(p.payments, 40, 0.5);
    if (p.offered >= 100) assert.ok(p.goodput > 95);
  }
});

test("overload: costly rejections bring the collapse back", () => {
  near(end({ policy: "priority", reject: "dear", exports: 60 }).goodput, 80, 2);
  near(end({ policy: "priority", reject: "dear", exports: 140 }).goodput, 0, 0.5);
});

test("overload: clients that hold back rescue a server with costly rejections", () => {
  const e = end({ policy: "priority", reject: "dear", throttle: true, exports: 240 });
  assert.ok(e.payments > 38);
  assert.ok(e.goodput > 80);
});

test("overload: CPU is always fully accounted for", () => {
  for (const s of simulate(cfg({ policy: "priority", reject: "dear", throttle: true })).seconds)
    near(s.good.reduce((a, b) => a + b, 0) + s.late + s.rejecting + s.idle, 100, 1e-6);
});

test("overload: the guided scenarios complete the challenges, and reset clears them", () => {
  let s = run(init(), { type: "predict", value: "100" }, { type: "start" });
  assert.equal(run(s, { type: "predict", value: "0" }).prediction, "100", "the prediction is locked");
  assert.ok(challengeDone(s, "collapse"));
  s = run(s, { type: "set", patch: { policy: "priority", exports: 200 } });
  assert.ok(challengeDone(s, "protect"));
  s = run(s, { type: "set", patch: { reject: "dear" } });
  assert.ok(challengeDone(s, "rejections"));
  assert.ok(!challengeDone(s, "throttle"));
  s = run(s, { type: "set", patch: { throttle: true } });
  assert.ok(challengeDone(s, "throttle"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
