import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, LEASE_MS, START, at, init, lateNames, revealed, simulate, step, type Action, type Hows, type State,
} from "../src/playgrounds/python-asyncio/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const sim = (hows: Partial<Hows> = {}, slow = 400) => simulate({ hows: { ...START.hows, ...hows }, slow });

test("python-asyncio: awaited calls overlap, so the batch takes as long as the slowest", () => {
  const r = sim();
  assert.deepEqual(lateNames(r), []);
  assert.ok(r.end < 415);
  assert.equal(r.leaseLost, null);
});

test("python-asyncio: scenario, one blocking call makes every other delivery late and loses the lease", () => {
  const s = run(init(), { type: "guess", guess: "b" }, { type: "how", name: "B", how: "block" });
  const r = simulate(s.config);
  assert.ok(revealed(s));
  assert.deepEqual(lateNames(r), ["A", "C", "D"]);
  assert.ok(r.leaseLost !== null && r.worstGap > LEASE_MS);
  assert.ok(CHALLENGES[0].met(s.runs));
  const a = r.tasks[0];
  assert.ok(a.answered < 130 && a.done > 400, "A's answer was there long before A could run");
});

test("python-asyncio: at one moment, exactly one task runs and the others queue", () => {
  const m = at(sim({ B: "block" }), 200);
  assert.deepEqual([m.running, m.blocked], ["B", true]);
  assert.ok(m.ready.includes("A") && m.ready.includes("C") && m.ready.includes("D"));
  const free = at(sim(), 60);
  assert.equal(free.running, null);
  assert.deepEqual(free.ready, []);
  for (const how of ["await", "block", "thread"] as const) {
    const r = sim({ A: how, C: how });
    for (let t = 0; t < r.end; t++) {
      const on = r.lanes.filter((l) => l.spans.some((s) => t >= s.from && t < s.to && (s.cell === "run" || s.cell === "block")));
      assert.ok(on.length <= 1, `two tasks on the loop at ${t}`);
    }
  }
});

test("python-asyncio: scenario, a worker thread keeps the blocking library and nobody is late", () => {
  const s = run(init(), { type: "how", name: "B", how: "thread" });
  assert.deepEqual(lateNames(simulate(s.config)), []);
  assert.ok(CHALLENGES[1].met(s.runs));
});

test("python-asyncio: scenario, four blocking calls run one after another", () => {
  const all: Action[] = (["A", "B", "C", "D"] as const).map((name) => ({ type: "how", name, how: "block" }));
  const s = run(init(), ...all);
  const r = simulate(s.config);
  assert.ok(r.end >= 120 + 400 + 180 + 90);
  assert.ok(CHALLENGES[2].met(s.runs));
});

test("python-asyncio: a short blocking call delays others but keeps the lease; reset restores", () => {
  const r = sim({ B: "block" }, 150);
  assert.equal(r.leaseLost, null);
  assert.ok(lateNames(r).length > 0);
  assert.deepEqual(run(init(), { type: "slow", ms: 800 }, { type: "reset" }), init());
});
