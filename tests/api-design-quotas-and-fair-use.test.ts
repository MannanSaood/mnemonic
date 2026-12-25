import { test } from "node:test";
import assert from "node:assert/strict";
import { BUDGET, init, result, step, type Action, type State } from "../src/playgrounds/api-design-quotas-and-fair-use/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const told = run(init(), { type: "wait", value: "told" });

test("quota: trying again every second makes 300 refusals for 30 jobs", () => {
  const r = result(init());
  assert.deepEqual([r.refused, r.requests, r.done], [300, 330, 20]);
});
test("quota: Retry-After alone brings 20 programs back in one second", () => {
  const r = result(told);
  assert.deepEqual([r.refused, r.crowd, r.done], [30, 20, 20]);
});
test("quota: a random part flattens the crowd", () => {
  const r = result(run(told, { type: "random" }));
  assert.ok(r.crowd <= 8, String(r.crowd));
  assert.ok(r.refused < 60, String(r.refused));
});
test("quota: counting by work keeps every window within the plan and takes longer", () => {
  const free = result(run(told, { type: "random" })), cost = result(run(told, { type: "random" }, { type: "cost" }));
  assert.ok(free.hardest > BUDGET);
  assert.ok(cost.hardest <= BUDGET);
  assert.ok(cost.done > free.done);
  for (const wait of ["second", "double", "told"] as const) for (const c of [false, true]) {
    const x = result({ ...init(), wait, cost: c });
    assert.equal(x.requests - x.refused, 30);
  }
  console.log(free.crowd, free.refused, free.done, free.hardest, cost.crowd, cost.refused, cost.done, result(run(init(), { type: "wait", value: "double" })));
});
