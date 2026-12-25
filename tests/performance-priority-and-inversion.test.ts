import { test } from "node:test";
import assert from "node:assert/strict";
import { START, init, revealed, run, step, tasks, waited } from "../src/playgrounds/performance-priority-and-inversion/model.ts";

test("priority inversion: the most important thread finishes last", () => {
  const { end } = run(START);
  assert.deepEqual(end, { report: 11, ship: 16, request: 19 });
});

test("priority inversion: without the report the wait is only the critical section", () => {
  assert.equal(run({ ...START, report: false }).end.request, 11);
  assert.equal(waited({ ...START, report: false }), 5);
});

test("priority inversion: inheritance takes the report out of the wait", () => {
  const r = run({ ...START, inherit: true });
  assert.equal(r.end.request, 11);
  assert.ok(r.rows.ship.includes("boost"));
});

test("priority inversion: a short critical section is best, and inheritance adds nothing to it", () => {
  assert.equal(run({ ...START, short: true }).end.request, 6);
  assert.deepEqual(run({ ...START, short: true }), run({ ...START, short: true, inherit: true }));
});

test("priority inversion: one thread runs at a time, and all work gets done", () => {
  for (const inherit of [true, false]) for (const short of [true, false]) {
    const s = { inherit, short, report: true }, r = run(s);
    for (let i = 0; i < r.length; i++) assert.ok(Object.values(r.rows).filter((x) => ["run", "hold", "boost"].includes(x[i])).length <= 1);
    assert.equal(r.length, tasks(s).reduce((n, t) => n + t.ops.length, 0));
  }
});

test("priority inversion: playing the scenarios", () => {
  let s = step(init(), { type: "guess", value: "request" });
  assert.ok(!revealed(s));
  s = step(s, { type: "run" });
  s = step(s, { type: "set", value: { inherit: true } });
  assert.deepEqual(s.tried, [19, 11]);
});
