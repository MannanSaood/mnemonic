import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEALTHY_US, STEPS, TICKETS, coresHelped, coresTried, init, solved, solvedCount, step, ticketOf, total, trace,
  type Action, type State,
} from "../src/playgrounds/linux-linux-big-picture/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("big picture: every ticket slows a step that belongs to its culprit", () => {
  for (const t of TICKETS) {
    assert.equal(STEPS.find((x) => x.id === t.step)!.lane, t.culprit);
    assert.ok(total(trace(t, false)) > 50 * HEALTHY_US);
    assert.equal(total(trace(t, false, true)), HEALTHY_US);
  }
  assert.equal(new Set(TICKETS.map((t) => t.culprit)).size, 4);
  assert.equal(HEALTHY_US, 580);
});

test("big picture: ticket A, the scheduler is calm and the block layer is not", () => {
  let s = run(init(), { type: "look", sub: "sched" });
  assert.equal(solved(s, "archive"), false);
  s = run(s, { type: "look", sub: "block" });
  assert.equal(solved(s, "archive"), true);
  assert.equal(s.step, "disk");
  assert.deepEqual(step(s, { type: "look", sub: "net" }), s, "a solved ticket is closed");
});

test("big picture: adding cores fixes one ticket of four", () => {
  let s = init();
  for (const t of TICKETS) s = run(s, { type: "ticket", id: t.id }, { type: "cores" });
  assert.equal(coresTried(s).length, 4);
  assert.equal(coresHelped(s), 1);
  assert.equal(total(trace(ticketOf("report"), true)), HEALTHY_US);
  assert.equal(total(trace(ticketOf("archive"), true)), total(trace(ticketOf("archive"), false)));
});

test("big picture: ticket D shows only in the socket, pressure stays quiet", () => {
  const t = ticketOf("customer");
  assert.match(t.evidence.net.out, /Send-Q 187392/);
  for (const k of ["sched", "mem", "block"] as const) assert.ok(Number(/avg10=([\d.]+)/.exec(t.evidence[k].out)![1]) < 1);
});

test("big picture: solving all four, prediction locks, reset clears", () => {
  let s = run(init(), { type: "predict", value: "4" }, { type: "predict", value: "1" });
  assert.equal(s.prediction, "4");
  for (const t of TICKETS) s = run(s, { type: "ticket", id: t.id }, { type: "look", sub: t.culprit });
  assert.equal(solvedCount(s), 4);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
