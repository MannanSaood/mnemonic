import { test } from "node:test";
import assert from "node:assert/strict";
import { init, missed, repeats, step, type Action, type State } from "../src/playgrounds/api-design-pagination-contract/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const read: Action = { type: "read" }, arrive: Action = { type: "arrive" };

test("paging: two arrivals make the page number repeat two orders, the cursor none", () => {
  const s = run(init(), read, arrive, arrive, read);
  assert.deepEqual(s.offset.pages, [[112, 111, 110, 109], [110, 109, 108, 107]]);
  assert.equal(repeats(s.offset), 2);
  assert.deepEqual(s.cursor.pages[1], [108, 107, 106, 105]);
  assert.equal(repeats(s.cursor), 0);
});
test("paging: a delete makes the page number miss an order without an error", () => {
  const s = run(init(), read, { type: "remove", id: 110 }, { type: "finish" });
  assert.deepEqual(missed(s, "offset"), [108]);
  assert.deepEqual(missed(s, "cursor"), []);
  assert.ok(s.offset.done && s.cursor.done);
});
test("paging: a quiet list is read once by both, in three pages", () => {
  const s = run(init(), { type: "finish" });
  assert.equal(s.cursor.pages.flat().length, 12);
  assert.equal(repeats(s.offset) + missed(s, "offset").length + missed(s, "cursor").length, 0);
});
test("paging: a cursor built by the client breaks when the inside changes, a sealed one does not", () => {
  const mid = run(init(), read, { type: "change" });
  assert.ok(run(mid, { type: "finish" }).cursor.done);
  const bad = run(mid, { type: "builtBy", value: "client" }, { type: "finish" });
  assert.ok(bad.cursor.error && !bad.cursor.done);
});
