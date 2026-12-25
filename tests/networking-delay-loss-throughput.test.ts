import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CASES, bdp, bestFix, init, largest, parts, saved, sendMs, step, withFix, type Action, type State,
} from "../src/playgrounds/networking-delay-loss-throughput/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("delay: textbook numbers", () => {
  near(sendMs(1500, 10), 1.2);
  assert.equal(bdp({ calls: 1, size: 0, rtt: 80, rate: 100, queued: 0 }), 1_000_000);
});

test("delay: twelve small calls are nearly all distance, and a faster link hardly helps", () => {
  const p = CASES.orders;
  near(parts(p).total, 960.96);
  assert.equal(largest(p), "distance");
  assert.ok(saved(p, "rate") / parts(p).total < 0.01);
  near(saved(p, "batch"), 880);
  assert.equal(bestFix(p), "batch");
});

test("delay: batching sends the same bytes", () => {
  near(parts(withFix(CASES.orders, "batch")).sending, parts(CASES.orders).sending);
});

test("delay: a big file is nearly all sending, and only the faster link helps", () => {
  const p = CASES.backup;
  near(parts(p).total, 40_080);
  near(saved(p, "rate"), 36_000);
  assert.equal(saved(p, "batch"), 0);
  assert.equal(bestFix(p), "rate");
});

test("delay: a small call behind a backup is mostly queue, and a faster link drains it too", () => {
  const p = CASES.shared;
  near(parts(p).queue, 200);
  assert.equal(largest(p), "queue");
  near(saved(p, "queue"), 200);
  near(saved(p, "rate"), 180.072);
  assert.equal(bestFix(p), "queue");
});

test("delay: buying the link on the order page reveals the prediction, which is then fixed", () => {
  const s = run(init(), { type: "predict", value: "ten" }, { type: "fix", fix: "rate" }, { type: "predict", value: "hardly" });
  assert.equal(s.revealed, true);
  assert.equal(s.prediction, "ten");
  assert.deepEqual(s.tried, ["rate"]);
});

test("delay: changing a number makes the case your own and clears the fix", () => {
  const s = run(init(), { type: "fix", fix: "batch" }, { type: "set", key: "rtt", value: 5 });
  assert.equal(s.which, "own");
  assert.equal(s.fix, "none");
  assert.deepEqual(s.tried, []);
  assert.equal(s.path.calls, 12);
  assert.equal(run(s, { type: "case", which: "backup" }).path.size, 500_000_000);
});

test("delay: the parts always add up and no fix makes a request slower", () => {
  for (const calls of [1, 7, 20]) for (const size of [200, 10_000_000]) for (const queued of [0, 5_000_000]) {
    const p = { calls, size, rtt: 33, rate: 50, queued };
    const x = parts(p);
    near(x.total, x.distance + x.sending + x.queue);
    for (const f of ["rate", "batch", "closer", "queue"] as const) assert.ok(saved(p, f) >= -1e-9);
  }
});
