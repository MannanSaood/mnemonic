import { test } from "node:test";
import assert from "node:assert/strict";
import { PLANS, empty, init, step, type Action, type State } from "../src/playgrounds/delivery-and-cloud-old-and-new-together/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());
const next: Action = { type: "next" }, back: Action = { type: "back" }, small: Action = { type: "plan", value: "small" };
const times = (n: number, s: State) => { for (let i = 0; i < n; i++) s = step(s, next); return s; };

test("in one release the old version fails as soon as the column has a new name", () => {
  const s = play(next);
  assert.equal(s.reports[0].failed, 100);
  assert.match(s.reports[0].why, /mail does not exist/);
  assert.deepEqual(times(1, s).reports.map((r) => r.failed), [100, 0]);
});

test("after the release a rollback fails completely", () => {
  const s = step(times(3, init()), back);
  assert.deepEqual(s.running, ["v1"]);
  assert.equal(s.reports[0].failed, 100);
  assert.ok(s.seen.backFails);
});

test("in small steps no request fails, and each step but the last can be undone", () => {
  let s = play(small);
  for (let i = 1; i < PLANS.small.length; i++) {
    s = times(1, s);
    assert.equal(s.reports.reduce((a, r) => a + r.failed, 0), 0, PLANS.small[i].label);
    const b = step(s, back);
    assert.equal(b.reports[0].failed > 0, i === PLANS.small.length - 1, `rollback at ${PLANS.small[i].label}`);
  }
  assert.ok(s.seen.doneClean);
  assert.equal(s.failed.small, 0);
});

test("forgetting the copy shows when a version reads the new column", () => {
  const s = times(5, play(small, { type: "forget" }));
  assert.equal(s.reports.find((r) => r.ver === "v2")!.failed, 0);
  assert.ok(s.reports.find((r) => r.ver === "v3")!.failed > 0 && s.seen.emptyRead);
  const t = step(s, { type: "copy" });
  assert.equal(empty(t, "email"), 0);
  assert.equal(times(1, t).reports[0].failed, 0);
});

test("a rollback to v1 leaves new gaps, so the copy has to run again", () => {
  const s = step(times(4, play(small)), back);
  assert.equal(s.reports[0].failed, 0);
  assert.equal(empty(s, "email"), 5);
  const again = times(2, s);
  assert.ok(again.reports.find((r) => r.ver === "v3")!.failed > 0);
});
