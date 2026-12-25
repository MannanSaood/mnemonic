import { test } from "node:test";
import assert from "node:assert/strict";
import { arrivals, init, result, step, type Action, type State } from "../src/playgrounds/data-engineering-incremental-models/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" };

test("incremental: without looking back, every late sale is lost", () => {
  const r = result(run(init(), go));
  assert.ok(r.late > 2000);
  assert.equal(r.missing, r.late);
});
test("incremental: looking back as far as rows are late loses nothing, one day less loses some", () => {
  for (const delay of [1, 3, 5, 10]) {
    const s = run(init(), go, { type: "delay", value: delay });
    assert.equal(result(step(s, { type: "back", value: delay })).missing, 0);
    assert.ok(result(step(s, { type: "back", value: delay - 1 })).missing > 0);
  }
});
test("incremental: looking back costs more reading and far less than a full rebuild", () => {
  const a = result(run(init(), go)), b = result(run(init(), go, { type: "back", value: 5 }));
  assert.ok(b.read > 5 * a.read);
  assert.ok(b.read < b.full / 2);
});
test("incremental: filtering by arrival misses nothing and reads each row once", () => {
  const r = result(run(init(), go, { type: "mode", value: "arrival" }));
  assert.equal(r.missing, 0);
  assert.equal(r.read, r.days.reduce((n, d) => n + d.there, 0));
});
test("incremental: a weekly rebuild repairs the days before it, tried values, reset", () => {
  const s = run(init(), go, { type: "back", value: 2 }, { type: "back", value: 5 });
  assert.deepEqual(s.tried.map((t) => t.back), [0, 2, 5]);
  const w = run(init(), go, { type: "weekly", on: true });
  assert.ok(result(w).missing > 0 && result(w).missing < result(init()).missing / 2);
  for (const delay of [1, 4, 7]) assert.equal(arrivals({ ...init(), late: 35, delay }).reduce((x, y) => x + y, 0), 100);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
