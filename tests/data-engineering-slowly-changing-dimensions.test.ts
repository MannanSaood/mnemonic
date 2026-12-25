import { test } from "node:test";
import assert from "node:assert/strict";
import { init, reports, right, rows, step, type Action, type State } from "../src/playgrounds/data-engineering-slowly-changing-dimensions/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const moved = run(init(), { type: "change" });

test("scd: overwriting moves last year's sales, a row per period does not", () => {
  assert.deepEqual(reports(init(), "overwrite")[0].got, { North: 600, South: 320 });
  assert.deepEqual(reports(moved, "overwrite")[0].got, { North: 200, South: 720 });
  assert.deepEqual(reports(moved, "versions")[0].got, { North: 600, South: 320 });
  assert.deepEqual(reports(moved, "versions")[1].got, { North: 400, South: 520 });
  assert.equal(right(moved, "versions"), true);
  assert.equal(right(moved, "overwrite"), false);
});
test("scd: a typo wants to be overwritten", () => {
  const s = run(moved, { type: "kind", value: "typo" });
  assert.equal(right(s, "overwrite"), true);
  assert.equal(right(s, "versions"), false);
});
test("scd: a question about today's customers is right in both", () => {
  const s = run(moved, { type: "question", value: "now" });
  assert.equal(right(s, "overwrite") && right(s, "versions"), true);
});
test("scd: any quarter works, and history of logins makes many rows", () => {
  for (let q = 1; q < 8; q++) assert.equal(right(run(moved, { type: "at", quarter: q }), "versions"), true);
  assert.equal(run(moved, { type: "at", quarter: 0 }).at, 1);
  assert.equal(rows(moved, "versions"), 4);
  assert.equal(rows({ ...moved, logins: true }, "versions"), 2190);
  assert.deepEqual(step(moved, { type: "reset" }), init());
});
