import { test } from "node:test";
import assert from "node:assert/strict";
import { SERVER_TIME, expected, init, revealed, step, timeIn, type Setup, type State } from "../src/playgrounds/react-hydration/model.ts";

/** Plays a visit in which React does what the model expects. */
function visit(s: State, setup: Partial<Setup>, note = "Ring twice"): State {
  let t = step(step(step(s, { type: "setup", value: setup }), { type: "open" }), { type: "dead" });
  const e = expected(t.setup), page = e.rebuilt !== "page";
  t = step(t, { type: "live", result: { errors: e.errors ? 1 : 0, kept: { page, date: e.rebuilt === "nothing" }, noteBefore: note, noteAfter: page ? note : "", time: e.time } });
  return t;
}
const base = init().setup;

test("react-hydration: which part is built again", () => {
  const rebuilt = (v: Partial<Setup>) => expected({ ...base, ...v }).rebuilt;
  assert.notEqual(timeIn("Asia/Kolkata"), SERVER_TIME());
  assert.deepEqual([rebuilt({}), rebuilt({ boundary: true }), rebuilt({ zone: "UTC" }), rebuilt({ date: "after" })], ["page", "date", "nothing", "nothing"]);
  assert.equal(rebuilt({ zone: "UTC", menu: "raw", boundary: true }), "page");
});

test("react-hydration: silencing keeps the wrong time", () => {
  const e = expected({ ...base, date: "silent" });
  assert.deepEqual([e.errors, e.timeRight, e.time], [false, false, SERVER_TIME()]);
  assert.ok(expected({ ...base, date: "after" }).timeRight);
});

test("react-hydration: playing the challenges", () => {
  let s = visit(init(), {});
  assert.deepEqual(s.done, ["dead", "lost"]);
  assert.ok(revealed(s));
  s = visit(s, { date: "silent" });
  assert.ok(s.done.includes("silent"));
  s = visit(s, { date: "after" });
  assert.equal(s.done.length, 4);
  assert.equal(step(s, { type: "dead" }).deadClicks, 1);
});
