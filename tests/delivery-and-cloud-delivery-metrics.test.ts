import { test } from "node:test";
import assert from "node:assert/strict";
import { init, measure, play, step, users } from "../src/playgrounds/delivery-and-cloud-delivery-metrics/model.ts";

const base = measure(play(null).records), was = users(play(null).truth);
const after = (t: Parameters<typeof play>[0]) => { const p = play(t); return { m: measure(p.records), u: users(p.truth) }; };

test("the month as it was", () => {
  assert.equal(base.failRate, 0.2);
  assert.equal(base.rework, 0.2);
  assert.equal(base.perWeek, 2.5);
  assert.equal(base.recovery, 5);
  assert.deepEqual([was.changes, was.badHours], [26, 10]);
});

test("empty deploys halve the fail rate and double the frequency, users notice nothing", () => {
  const { m, u } = after("empty");
  assert.equal(m.failRate, 0.1);
  assert.equal(m.perWeek, 5);
  assert.equal(m.lead, base.lead);
  assert.deepEqual(u, was);
});

test("renaming failures and moving the clock change records only", () => {
  assert.equal(after("relabel").m.failRate, 0);
  assert.equal(after("relabel").m.recovery, null);
  assert.deepEqual(after("relabel").u, was);
  assert.equal(after("clock").m.lead, 0.5);
  assert.deepEqual(after("clock").u, was);
});

test("deploying rarely makes everything worse", () => {
  const { m, u } = after("rare");
  assert.ok(m.lead > base.lead && m.perWeek < base.perWeek && m.recovery! > base.recovery! && m.failRate > base.failRate);
  assert.ok(u.badHours > was.badHours && u.real > was.real);
});

test("small deploys with a quick way back improve all five and what users feel", () => {
  const { m, u } = after("real");
  assert.ok(m.lead < base.lead && m.perWeek > base.perWeek && m.recovery! < base.recovery! && m.failRate < base.failRate && m.rework < base.rework);
  assert.equal(u.changes, was.changes);
  assert.ok(u.badHours < was.badHours && u.real < was.real);
});

test("tried plans are remembered", () => {
  const s = step(step(init(), { type: "trick", value: "empty" }), { type: "trick", value: "real" });
  assert.deepEqual(s.tried, ["empty", "real"]);
});
