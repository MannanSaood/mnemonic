import { test } from "node:test";
import assert from "node:assert/strict";
import { init, pageCalls, result, step, type Action, type State } from "../src/playgrounds/api-design-modelling-resources/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("resources: copying the tables makes four internal changes into twelve fixes", () => {
  const r = result(run(init(), { type: "year" }));
  assert.equal(r.broken.length, 4);
  assert.equal(r.fixes, 12);
  assert.equal(r.calls.length, 7);
  assert.ok(r.revealed);
});
test("resources: the client's words make the same year silent, and the page one call", () => {
  const r = result(run(init(), { type: "year" }, { type: "all", value: "client" }));
  assert.deepEqual([r.broken.length, r.fixes, r.quiet, r.calls.length], [0, 0, 4, 1]);
});
test("resources: each decision protects against its own change only", () => {
  const s = run(init(), { type: "shape", part: "cancel", value: "client" }, { type: "run", part: "cancel" });
  assert.equal(result(s).broken.length, 0);
  assert.deepEqual(result(run(s, { type: "run", part: "id" })).broken, ["id"]);
  assert.ok(pageCalls(run(init(), { type: "shape", part: "id", value: "client" }))[0].includes("ord_7Hq2"));
  assert.equal(run(s, { type: "run", part: "cancel" }).ran.length, 0, "pressing again takes the change back");
});
