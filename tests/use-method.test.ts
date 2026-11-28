import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COST, INCIDENTS, METRICS, RESOURCES, USE_ORDER, WRONG_FIX_MIN,
  cell, init, nextUseCell, step, streetlightPath, summary, usePath,
  type Action, type State,
} from "../src/playgrounds/use-method/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const byId = (id: string) => INCIDENTS.findIndex((i) => i.id === id);

test("use: every incident has one culprit, and only the culprit reads bad", () => {
  assert.equal(new Set(INCIDENTS.map((i) => i.id)).size, INCIDENTS.length);
  for (const inc of INCIDENTS) {
    for (const r of RESOURCES) {
      const anyBad = METRICS.some((m) => inc.readings[r.id][m].status === "bad");
      assert.equal(anyBad, r.id === inc.culprit, `${inc.id}: ${r.id}`);
    }
  }
});

test("use: most incidents carry a red herring, a busy resource that is not saturated", () => {
  const withHerring = INCIDENTS.filter((inc) =>
    RESOURCES.some((r) => r.id !== inc.culprit && METRICS.some((m) => inc.readings[r.id][m].status === "busy")));
  assert.ok(withHerring.length >= 5);
});

test("use: the checklist reads errors first and covers all 18 cells", () => {
  assert.equal(USE_ORDER.length, 18);
  assert.equal(USE_ORDER[0], "cpu.E");
  assert.deepEqual(USE_ORDER.slice(0, 3), ["cpu.E", "cpu.U", "cpu.S"]);
  assert.ok(COST.E < COST.U);
});

test("use: the USE checklist finds the culprit in every incident", () => {
  for (const inc of INCIDENTS) {
    const p = usePath(inc);
    assert.equal(p.found, true, inc.id);
    assert.equal(p.blamed, inc.culprit);
  }
  const pool = usePath(INCIDENTS[byId("pool")]);
  assert.equal(pool.checks, 15);
  assert.equal(pool.minutes, 25);
});

test("use: the streetlight path only finds a CPU problem", () => {
  for (const inc of INCIDENTS) {
    const p = streetlightPath(inc);
    assert.equal(p.found, inc.culprit === "cpu", inc.id);
    assert.ok(p.steps.every((s) => s.kind === "fix" || s.cell?.startsWith("cpu.")), "it never leaves the CPU");
  }
  const pool = streetlightPath(INCIDENTS[byId("pool")]);
  assert.ok(pool.minutes > usePath(INCIDENTS[byId("pool")]).minutes, "and on the pool incident it is slower and fails");
});

test("use: on the CPU incident both paths are quick", () => {
  const inc = INCIDENTS[byId("cpu")];
  assert.ok(streetlightPath(inc).minutes <= 5);
  assert.ok(usePath(inc).minutes <= 5);
});

test("use: checks need a prediction first, cost minutes, and cannot repeat", () => {
  let s = run(init(), { type: "check", cell: "cpu.U" });
  assert.equal(s.checked.length, 0, "no prediction, no clock");
  s = run(s, { type: "guess", value: "cpu" }, { type: "check", cell: "cpu.U" }, { type: "check", cell: "cpu.U" }, { type: "check", cell: "pool.E" });
  assert.deepEqual(s.checked, ["cpu.U", "pool.E"]);
  assert.equal(s.minutes, COST.U + COST.E);
  assert.equal(run(s, { type: "guess", value: "disk" }).guess, "cpu", "the prediction is locked once the clock runs");
});

test("use: a wrong fix costs time; the right one solves and writes the reader's sentence", () => {
  let s = run(init(), { type: "guess", value: "cpu" }, { type: "check", cell: "cpu.U" }, { type: "blame", resource: "cpu" });
  assert.equal(s.solved, false);
  assert.equal(s.minutes, COST.U + WRONG_FIX_MIN);
  s = run(s, { type: "check", cell: "pool.E" }, { type: "check", cell: "pool.S" }, { type: "blame", resource: "pool" });
  assert.equal(s.solved, true);
  assert.equal(s.history[0].wrongFixes, 1);
  const text = summary(s)!;
  assert.match(text, /3 checks and 20 minutes, after 1 wrong fix/);
  assert.match(text, /15 checks and 25 minutes/);
  assert.match(text, /never looked at the DB pool/);
  assert.ok(s.done.includes("herring") && s.done.includes("software"));
  assert.ok(!s.done.includes("clean"));
});

test("use: challenges can all be completed, and reset clears them", () => {
  // Pool, straight to the answer: clean, herring, software, and faster than the checklist.
  let s = run(init(), { type: "guess", value: "pool" }, { type: "check", cell: "pool.E" }, { type: "check", cell: "pool.S" }, { type: "blame", resource: "pool" });
  assert.deepEqual([...s.done].sort(), ["beat", "clean", "herring", "software"]);
  s = run(s, { type: "incident", index: s.incident + 1 });
  assert.equal(s.solved, false);
  assert.equal(s.guess, null);
  assert.equal(s.done.length, 4, "progress survives the next incident");
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("use: the guide points at the next unchecked cell in checklist order", () => {
  let s = run(init(), { type: "guess", value: "disk" });
  assert.equal(nextUseCell(s), "cpu.E");
  s = run(s, { type: "check", cell: "cpu.E" }, { type: "check", cell: "cpu.S" });
  assert.equal(nextUseCell(s), cell("cpu", "U"));
});

test("use: incident index wraps both ways", () => {
  assert.equal(run(init(), { type: "incident", index: INCIDENTS.length }).incident, 0);
  assert.equal(run(init(), { type: "incident", index: -1 }).incident, INCIDENTS.length - 1);
});
