import { test } from "node:test";
import assert from "node:assert/strict";
import { DETAILS, brokenBy, init, result, step, users, type Action, type State } from "../src/playgrounds/api-design-contract-and-observable-behaviour/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("contract: six undocumented changes break most of the 50 clients", () => {
  const s = run(init(), { type: "changeAll" });
  assert.equal(result(s).broken.length, 32);
  assert.ok(result(s).broken.length > 25);
  for (const d of DETAILS) assert.ok(users(s, d.id) > 0 && users(s, d.id) < 20, "each detail alone has few users");
});
test("contract: with three clients the same changes are nearly free", () => {
  assert.ok(result(run(init(), { type: "changeAll" }, { type: "clients", n: 3 })).broken.length <= 3);
  assert.equal(result(run(init(), { type: "change", id: "emptyField" }, { type: "clients", n: 3 })).broken.length, 0);
});
test("contract: a promised or varying detail breaks nobody", () => {
  const s = run(init(), { type: "launch", id: "sort", value: "promise" }, { type: "launch", id: "errorText", value: "vary" }, { type: "change", id: "sort" }, { type: "change", id: "errorText" });
  const r = result(s);
  assert.deepEqual([r.broken.length, r.refused, r.free], [0, 1, 1]);
});
test("contract: latency cannot be made to vary, undo works, a broken client says why", () => {
  assert.equal(run(init(), { type: "launch", id: "latency", value: "vary" }).launch.latency, "silent");
  const s = run(init(), { type: "change", id: "sort" });
  assert.deepEqual(brokenBy(s, 1), ["sort"]);
  assert.equal(result(run(s, { type: "change", id: "sort" })).broken.length, 0);
  assert.equal(run(s, { type: "clients", n: 0 }).clients, 1);
});
