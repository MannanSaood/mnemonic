import { test } from "node:test";
import assert from "node:assert/strict";
import { ALERTS, BEFORE, NEEDED, RIGHT, TOTAL, init, live, misplaced, step, type Action, type Routes, type State } from "../src/playgrounds/reliability-on-call-sustainability/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sorted = Object.fromEntries(ALERTS.map((a) => [a.id, RIGHT[a.need]])) as Routes;

test("on-call: three of 45 pages needed a person right away", () => {
  assert.equal(TOTAL, 45);
  assert.equal(NEEDED, 3);
  assert.ok(ALERTS.every((a) => a.fired.every((t) => t >= 0 && t < 168)));
});

test("on-call: paging on everything wakes people every night and hides the real page", () => {
  assert.equal(BEFORE.quiet, 42);
  assert.equal(BEFORE.nights, 7);
  assert.equal(BEFORE.look, 40);
  assert.equal(BEFORE.hurt, 180);
  assert.equal(BEFORE.spare, -13);
});

test("on-call: the right sorting leaves three pages, two nights and time to fix causes", () => {
  const w = live(sorted);
  assert.deepEqual([w.pages, w.quiet, w.nights, w.look, w.hurt, w.spare], [3, 0, 2, 3, 69, 8]);
  assert.deepEqual(w.missed, []);
  assert.equal(misplaced(sorted).length, 0);
});

test("on-call: deleting everything is quiet, and customers pay for it", () => {
  const w = live(run(init(), { type: "all", route: "delete" }).routes);
  assert.equal(w.pages, 0);
  assert.equal(w.look, null);
  assert.equal(w.hurt, 330);
  assert.equal(w.missed.length, 2);
});

test("on-call: slow problems as pages cost sleep and attention, as tickets they get done", () => {
  const w = live({ ...sorted, disk: "page", cert: "page" });
  assert.ok(w.look! > 30 && w.nights > 2);
  assert.equal(live({ ...sorted, cpu: "ticket" }).spare, 5);
});

test("on-call: more people change nothing about the pager, and reset clears", () => {
  const s = run(init(), { type: "predict", value: "most" }, { type: "start" }, { type: "predict", value: "few" }, { type: "people", n: 8 });
  assert.equal(s.prediction, "most");
  assert.deepEqual(live(s.routes), BEFORE);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
