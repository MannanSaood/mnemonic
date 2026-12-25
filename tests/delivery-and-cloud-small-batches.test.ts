import { test } from "node:test";
import assert from "node:assert/strict";
import { chanceBad, init, quarter, step, type Action, type State } from "../src/playgrounds/delivery-and-cloud-small-batches/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());

test("the lesson's chances: 5%, 40% and 87%", () => {
  assert.deepEqual([1, 10, 40].map((n) => Math.round(chanceBad(n, 5) * 100)), [5, 40, 87]);
});

test("size does not change the number of faults, only what they cost", () => {
  const [a, b, c] = [1, 10, 40].map((size) => quarter({ ...init(), size }));
  assert.equal(a.badChanges, 6);
  assert.equal(b.badChanges, 6);
  assert.equal(c.badChanges, 6);
  assert.deepEqual([a.searchHours, b.searchHours, c.searchHours], [0, 12, 18]);
  assert.ok(a.heldBack === 0 && b.heldBack === 54 && c.heldBack === 114);
  assert.ok(a.badReleases / a.releases.length < b.badReleases / b.releases.length);
  assert.equal(c.badReleases, c.releases.length);
});

test("releases cover every change once", () => {
  for (const size of [1, 5, 10, 20, 40]) assert.equal(quarter({ ...init(), size, perWeek: 5 }).releases.reduce((x, r) => x + r.size, 0), 60);
});

test("by hand, small releases cost more work than they save", () => {
  const a = quarter({ ...init(), size: 1, mode: "manual" }), b = quarter({ ...init(), size: 40, mode: "manual" });
  assert.ok(a.releaseHours > b.releaseHours + b.searchHours);
});

test("a hunt ends at the guilty change, by single tries or by halves", () => {
  let s = play({ type: "set", key: "size", value: 40 }, { type: "hunt" });
  while (!s.hunt!.found) s = step(s, { type: "half" });
  assert.ok(s.hunt!.minutes <= 180 && !s.hunt!.cleared.includes(s.hunt!.guilty));
  let t = play({ type: "set", key: "size", value: 5 }, { type: "hunt" });
  for (let i = 0; i < 5; i++) t = step(t, { type: "try", index: i });
  assert.ok(t.hunt!.found);
  assert.ok(play({ type: "set", key: "size", value: 1 }, { type: "hunt" }).hunt!.found);
});

test("runs are kept by size, and dropped when the team changes", () => {
  const s = play({ type: "run" }, { type: "set", key: "size", value: 1 }, { type: "run" });
  assert.deepEqual(s.runs.map((r) => r.size), [1, 10]);
  assert.equal(step(s, { type: "set", key: "fault", value: 2 }).runs.length, 0);
});
