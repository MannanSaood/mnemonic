import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, simulate, step, type Action, type State } from "../src/playgrounds/api-design-lost-updates-and-etags/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("etags: an optional check lets the old app erase Ana's change", () => {
  const s = run(init(), { type: "save" });
  assert.ok(result(s).anaErased && s.seenLoss);
  assert.equal(result(s).status, 200);
});
test("etags: requiring the tag stops the old app with a visible 428", () => {
  const r = simulate("oldApp", "required", "show", "other");
  assert.deepEqual([r.status, r.anaErased, r.ben, r.ticket.owner], [428, false, "stuck", "Ana"]);
});
test("etags: fetching a new tag and sending again erases in spite of the check", () => {
  for (const e of ["other", "same"] as const) assert.ok(simulate("page", "required", "resend", e).anaErased);
});
test("etags: merge keeps both when the fields differ, and asks when they do not", () => {
  const r = simulate("page", "required", "merge", "other");
  assert.deepEqual(r.ticket, { owner: "Ana", note: "Parcel is lost" });
  assert.equal(simulate("page", "required", "merge", "same").ben, "asked");
  assert.equal(simulate("page", "optional", "show", "same").ben, "asked");
  assert.equal(simulate("page", "required", "discard", "other").ben, "retype");
  assert.ok(simulate("page", "ignore", "merge", "other").anaErased);
});
