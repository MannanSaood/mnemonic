import { test } from "node:test";
import assert from "node:assert/strict";
import { bundle, graph, init, path, result, step, type Choice } from "../src/playgrounds/web-platform-shipping-javascript/model.ts";

const none = init().choice;
const c = (change: Partial<Choice>): Choice => ({ ...none, ...change });

test("shipping-javascript: the numbers in the lesson", () => {
  assert.equal(result(none).first, 890);
  assert.equal(result(c({ admin: true })).first, 785);
  const all = result(c({ admin: true, map: true, direct: true, apart: true }));
  assert.deepEqual([all.first, all.again], [194, 54]);
});

test("shipping-javascript: the barrel file keeps the chart in the first file", () => {
  const g = graph(c({ admin: true }));
  assert.deepEqual(path(g, "chart-lib"), ["main", "shop", "ui/index", "chart", "chart-lib"]);
  assert.equal(path(graph(c({ admin: true, direct: true })), "chart-lib"), null);
  assert.ok(result(c({ direct: true })).first > 880, "one step alone brings almost nothing");
});

test("shipping-javascript: no module is in two files", () => {
  for (const admin of [true, false]) for (const map of [true, false]) for (const direct of [true, false]) {
    const names = bundle(c({ admin, map, direct, apart: true })).flatMap((f) => f.modules);
    assert.equal(new Set(names).size, names.length);
  }
});

test("shipping-javascript: builds are kept per choice", () => {
  let s = step(step(init(), { type: "build" }), { type: "build" });
  assert.equal(s.runs.length, 1);
  s = step(step(s, { type: "toggle", key: "admin" }), { type: "build" });
  assert.equal(s.runs.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
