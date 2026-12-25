import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, step, type Action, type State } from "../src/playgrounds/api-design-contract-testing/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const by = (s: State) => Object.fromEntries(result(s).findings.map((f) => [f.method, f]));

test("contracts: mocks find nothing, the shared environment and the contract find the printer", () => {
  const f = by(init());
  assert.deepEqual(result(init()).broken, ["label printer"]);
  assert.deepEqual([f.mocks.found, f.shared.found, f.contracts.found], [[], ["label printer"], ["label printer"]]);
});
test("contracts: a client without a file is missed until it records one", () => {
  const s = run(init(), { type: "change", value: "status" });
  assert.deepEqual(by(s).contracts.missed, ["courier app"]);
  assert.deepEqual(by(run(s, { type: "file" })).contracts.missed, []);
});
test("contracts: a change of meaning with the same type is not seen", () => {
  const f = by(run(init(), { type: "change", value: "euros" }));
  assert.deepEqual(f.contracts.found, []);
  assert.equal(f.contracts.missed.length, 2);
});
test("contracts: a field that nobody uses breaks nobody", () => {
  assert.deepEqual(result(run(init(), { type: "change", value: "legacy" })).broken, []);
});
