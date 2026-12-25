import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, init, jobWorks, seenIn, step, thiefGets, type StmtId } from "../src/playgrounds/delivery-and-cloud-cloud-identity/model.ts";
const on = (...ids: StmtId[]) => new Set(ids);

test("default no, allow opens, deny wins", () => {
  assert.deepEqual(decide(on(), "read", "invoices/1"), { ok: false, by: null, via: "own" });
  assert.equal(decide(on("read"), "read", "invoices/1").ok, true);
  assert.deepEqual(decide(on("star", "deny"), "delete", "invoices/1"), { ok: false, by: "deny", via: "own" });
});
test("the star lets the job and the thief work", () => {
  assert.equal(jobWorks(on("star")), 3); assert.equal(thiefGets(on("star")), 4);
});
test("with the star, the deny is walked around through a machine", () => {
  assert.equal(thiefGets(on("star", "deny")), 4);
});
test("seven days hide the monthly call, ninety do not", () => {
  assert.deepEqual(seenIn(7).map((c) => c.id), ["r", "w"]); assert.equal(seenIn(90).length, 3);
  assert.equal(jobWorks(on("read", "write")), 2);
});
test("three narrow rights are enough for the job and nothing for the thief", () => {
  assert.equal(jobWorks(on("read", "write", "list")), 3); assert.equal(thiefGets(on("read", "write", "list")), 0);
  assert.equal(thiefGets(on("read", "write", "list", "deny", "pass")), 4);
});
test("the prediction is revealed when star and deny are both on", () => {
  assert.equal(step(init(), { type: "toggle", id: "deny" }).sawBoth, true);
});
