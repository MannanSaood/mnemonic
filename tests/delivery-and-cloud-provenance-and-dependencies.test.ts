import { test } from "node:test";
import assert from "node:assert/strict";
import { AFFECTED, IMAGES, admit, init, search, step } from "../src/playgrounds/delivery-and-cloud-provenance-and-dependencies/model.ts";

test("each search finds more, and only the parts lists admit what they do not know", () => {
  assert.equal(AFFECTED, 11);
  assert.deepEqual(search("manifest", 4), { hits: 3, missed: 8, unknown: 0, minutes: 160 });
  assert.deepEqual(search("lock", 4), { hits: 8, missed: 3, unknown: 0, minutes: 160 });
  assert.deepEqual(search("parts", 4), { hits: 10, missed: 0, unknown: 3, minutes: 1 });
});
test("a signature lets the laptop and the branch in, provenance does not", () => {
  const runs = (r: "none" | "signature" | "provenance") => IMAGES.filter((i) => admit(i, r).ok).map((i) => i.id);
  assert.deepEqual(runs("none"), ["main", "laptop", "branch", "changed"]);
  assert.deepEqual(runs("signature"), ["main", "laptop", "branch"]);
  assert.deepEqual(runs("provenance"), ["main"]);
});
test("the reader's minutes are used and kept in range", () => {
  assert.equal(step(init(), { type: "each", value: 0 }).each, 1);
  assert.equal(search("lock", step(init(), { type: "each", value: 10 }).each).minutes, 400);
});
