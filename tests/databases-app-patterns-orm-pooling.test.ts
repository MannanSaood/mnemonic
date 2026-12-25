import { test } from "node:test";
import assert from "node:assert/strict";
import { POOLS, SECONDS, START, challengeDone, hold, init, simulate, step, type Action, type Config, type State } from "../src/playgrounds/databases-app-patterns-orm-pooling/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const cfg = (p: Partial<Config>): Config => ({ ...START, ...p });

test("pooling: connections in use follow from rate and hold time", () => {
  assert.equal(hold(START).total, 76.5);
  assert.equal(simulate(START).needed, 7.65);
  assert.equal(simulate(START).limit, "pool");
  assert.equal(simulate(cfg({ pool: 20 })).failed, 0);
});

test("pooling: once the CPU is used up, no pool size helps", () => {
  for (const pool of [20, 40]) assert.equal(simulate(cfg({ rate: 200, pool })).limit, "cpu");
  assert.equal(simulate(cfg({ rate: 200, pool: 20 })).capacity, simulate(cfg({ rate: 200, pool: 40 })).capacity);
});

test("pooling: loading together serves four times the traffic with the smallest pool", () => {
  const r = simulate(cfg({ loading: "together", rate: 400 }));
  assert.equal(r.failed, 0);
  assert.ok(r.needed < 2);
});

test("pooling: waiting for another service while holding undoes that", () => {
  const inside = simulate(cfg({ loading: "together", outside: "inside", rate: 400, pool: 40 }));
  assert.equal(inside.limit, "pool");
  assert.ok(inside.needed > 80);
  assert.equal(simulate(cfg({ loading: "together", outside: "after", rate: 400 })).failed, 0);
});

test("pooling: every request is either served, failed or still waiting", () => {
  for (const pool of POOLS) for (const rate of [50, 100, 200, 400]) {
    const r = simulate(cfg({ pool, rate })), waiting = r.waits[SECONDS - 1] * r.capacity;
    assert.ok(Math.abs(r.served + r.failed + waiting - rate * SECONDS) < 2);
  }
});

test("pooling: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "ok" }, { type: "set", patch: { pool: 40 } });
  assert.equal(s.revealed, false);
  s = run(s, { type: "set", patch: { rate: 200 } });
  assert.ok(s.revealed && challengeDone(s, "cpu"));
  s = run(s, { type: "set", patch: { loading: "together" } }, { type: "set", patch: { outside: "inside", pool: 5 } });
  assert.ok(challengeDone(s, "inside"));
  s = run(s, { type: "set", patch: { outside: "after", rate: 400 } });
  assert.ok(challengeDone(s, "fast"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
