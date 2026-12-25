import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGES, CHECKS, found, init, step, total, type Check, type State } from "../src/playgrounds/data-engineering-data-contracts/model.ts";

const withChecks = (...on: Check[]): State => ({ ...init(), ran: true, on });
const places = (s: State) => CHANGES.map((c) => found(s, c.id).place);

test("contracts: names and types stop the rename and the dropped field only", () => {
  assert.deepEqual(places(withChecks("schema")), ["build", "report", "report", "build"]);
  assert.equal(total(withChecks("schema")).wrong, 180000);
});
test("contracts: a known example finds the change to cents before it ships", () => {
  assert.equal(found(withChecks("schema", "example"), "cents").place, "build");
  assert.equal(found(withChecks("schema", "example"), "status").place, "report");
});
test("contracts: the warehouse alone finds all four a day late", () => {
  const s = withChecks("nightly");
  assert.ok(places(s).every((p) => p === "nightly"));
  assert.equal(total(s).wrong, 40000);
});
test("contracts: the entrance lets no wrong row in, and a build check saves the waiting", () => {
  assert.deepEqual(total(withChecks("entrance")), { wrong: 0, held: 20000 });
  assert.deepEqual(total(withChecks("example", "entrance")), { wrong: 0, held: 10000 });
  assert.deepEqual(total(withChecks("schema", "example", "entrance")), { wrong: 0, held: 5000 });
  for (const c of CHECKS) if (c.id !== "entrance") assert.ok(total(withChecks(c.id)).wrong > 0);
});
test("contracts: toggle and reset", () => {
  const s = step(step(init(), { type: "toggle", check: "schema" }), { type: "toggle", check: "entrance" });
  assert.deepEqual(s.on, ["entrance"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
