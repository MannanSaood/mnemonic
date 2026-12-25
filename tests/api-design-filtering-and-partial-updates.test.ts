import { test } from "node:test";
import assert from "node:assert/strict";
import { NEW_PHONE, STYLES, init, outcome, request, step } from "../src/playgrounds/api-design-filtering-and-partial-updates/model.ts";

test("patch: a full replace from the old app wipes the fields it does not know", () => {
  const o = outcome("old", "set", "put");
  assert.deepEqual(o.wiped, ["note", "vat_id"]);
  assert.equal(o.row.phone, NEW_PHONE);
  assert.ok(outcome("new", "set", "put").ok, "the new app gets away with it");
});
test("patch: a loose patch can set and cannot clear", () => {
  assert.ok(outcome("old", "set", "loose").ok);
  assert.deepEqual(outcome("old", "clear", "loose").ignored, ["phone"]);
});
test("patch: merge patch and mask do what was asked, for both apps and all wishes", () => {
  for (const app of ["old", "new"] as const) for (const wish of ["keep", "set", "clear"] as const) for (const style of ["merge", "mask"] as const) assert.ok(outcome(app, wish, style).ok, `${app} ${wish} ${style}`);
  assert.deepEqual(request("old", "clear", "merge").body, { phone: null });
  assert.deepEqual(request("old", "clear", "mask").body, {});
});
test("patch: even saving without a change is dangerous with a full replace", () => {
  assert.equal(outcome("old", "keep", "put").wiped.length, 2);
  assert.equal(STYLES.filter((x) => outcome("old", "clear", x.id).ok).length, 2);
  assert.ok(step(init(), { type: "send" }).sent);
});
