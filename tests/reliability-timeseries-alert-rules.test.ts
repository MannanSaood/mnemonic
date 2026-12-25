import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, counters, init, rate, run, step, takeaway, type Action, type Day, type Rule, type State } from "../src/playgrounds/reliability-timeseries-alert-rules/model.ts";

const day = (p: Partial<Day> = {}): Day => ({ deploy: true, blip: true, outage: 20, ...p });
const rule = (p: Partial<Rule> = {}): Rule => ({ order: "rate-first", window: 5, hold: 5, ...p });
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("alert rules: a drop is read as a restart from zero", () => {
  assert.equal(rate([100, 160, 30, 90], 3, 1.5), (60 + 30 + 60) / 90);
});

test("alert rules: each counter falls only at its own restart", () => {
  for (const c of counters(day())) assert.equal(c.filter((v, i) => i > 0 && v < c[i - 1]).length, 1);
  for (const c of counters(day({ deploy: false }))) assert.equal(c.filter((v, i) => i > 0 && v < c[i - 1]).length, 0);
});

test("alert rules: adding first turns a harmless deploy into hundreds of failures a second", () => {
  const quiet = day({ blip: false });
  const bad = run(rule({ order: "sum-first", hold: 0 }), quiet), good = run(rule({ hold: 0 }), quiet);
  assert.ok(bad.peak > 400);
  assert.equal(bad.needless, 1);
  assert.ok(good.peak < 15);
  assert.equal(good.needless, 0);
});

test("alert rules: without a restart both orders give the same values", () => {
  const a = run(rule({ order: "sum-first" }), day({ deploy: false })), b = run(rule(), day({ deploy: false }));
  a.values.forEach((v, i) => assert.ok(Math.abs(v - b.values[i]) < 1e-6));
});

test("alert rules: a hold of 5 minutes does not hide the deploy, 15 does and costs 10 more minutes", () => {
  assert.equal(run(rule({ order: "sum-first" }), day()).needless, 1);
  const hidden = run(rule({ order: "sum-first", hold: 15 }), day());
  assert.equal(hidden.needless, 0);
  assert.equal(hidden.toldAfter, 16.5);
  assert.equal(hidden.lost, 10650);
});

test("alert rules: rate first with a 5 minute hold gives one page after 6.5 minutes", () => {
  const r = run(rule(), day());
  assert.equal(r.pages.length, 1);
  assert.equal(r.toldAfter, 6.5);
  assert.equal(r.lost, 4686);
  assert.equal(run(rule({ hold: 0 }), day()).needless, 1, "without a hold time the blip pages");
});

test("alert rules: a short window restarts the hold time and misses the whole outage", () => {
  assert.equal(run(rule({ window: 1 }), day()).toldAfter, null);
  assert.equal(run(rule({ window: 1 }), day({ outage: 40 })).toldAfter, null);
});

test("alert rules: the challenges can be done and start undone", () => {
  let s = play(init(), { type: "predict", value: "spike" }, { type: "start" });
  for (const id of ["hide", "good", "flap"] as const) assert.equal(challengeDone(s, id), false);
  s = play(s, { type: "rule", patch: { hold: 15 } });
  assert.ok(challengeDone(s, "hide"));
  s = play(s, { type: "rule", patch: { order: "rate-first", hold: 5 } });
  assert.ok(challengeDone(s, "good"));
  s = play(s, { type: "rule", patch: { window: 1 } });
  assert.ok(challengeDone(s, "flap"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("alert rules: every setting has a takeaway with no holes", () => {
  for (const order of ["sum-first", "rate-first"] as const) for (const window of [1, 5, 15]) for (const hold of [0, 2, 5, 15]) for (const outage of [4, 20, 40]) for (const deploy of [true, false]) for (const blip of [true, false])
    assert.doesNotMatch(takeaway({ order, window, hold }, { deploy, blip, outage }), /null|NaN|undefined/);
});
