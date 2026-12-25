import { test } from "node:test";
import assert from "node:assert/strict";
import { CODES, FAULTS, RUNS, challengeDone, failures, init, runMany, simulate, step, type Action, type State } from "../src/playgrounds/distributed-systems-testing-and-observability/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("simulation: on a perfect network every version passes, and all runs are the same case", () => {
  for (const c of CODES) {
    const runs = runMany(1, c, []);
    assert.equal(failures(runs).length, 0);
    assert.equal(new Set(runs.map((r) => r.events.map((e) => e.text).join().replace(/k\d+/g, "k"))).size, 1);
  }
});

test("simulation: the same seed always gives the same run", () => {
  for (const seed of [5, 7, 42]) assert.deepEqual(simulate(seed, "fresh", FAULTS), simulate(seed, "fresh", FAULTS));
});

test("simulation: each fault alone breaks a plain retry in ten runs or more", () => {
  for (const f of FAULTS) assert.ok(failures(runMany(1, "fresh", [f])).length >= 10);
});

test("simulation: a random key survives the network and breaks on a crash", () => {
  assert.equal(failures(runMany(1, "memory", ["lose", "delay"])).length, 0);
  assert.ok(failures(runMany(1, "memory", ["crash"])).length > 0);
});

test("simulation: a key from the order id keeps the rule in 2,000 runs", () => {
  for (let i = 0; i < 20; i++) assert.equal(failures(runMany(i * RUNS + 1, "order", FAULTS)).length, 0);
});

test("simulation: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "few" }, { type: "run" });
  assert.ok(!s.revealed && failures(s.runs).length === 0);
  s = run(s, { type: "fault", fault: "lose" }, { type: "run" });
  assert.ok(s.revealed);
  s = run(s, { type: "open", seed: failures(s.runs)[0].seed });
  assert.ok(challengeDone(s, "replay"));
  s = run(s, { type: "fault", fault: "delay" }, { type: "fault", fault: "crash" }, { type: "code", code: "memory" }, { type: "run" });
  assert.ok(challengeDone(s, "memory"));
  s = run(s, { type: "code", code: "order" });
  assert.ok(challengeDone(s, "proven"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
