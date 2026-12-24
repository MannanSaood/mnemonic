import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, build, current, init, lookups, step, type Action, type State } from "../src/playgrounds/rust-traits/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const wired = () => play(init(), { type: "wireAll" });

test("rust-traits: 3 events to 4 sinks makes 12 generic copies, as the prediction says", () => {
  assert.equal(ANSWER, "product");
  const s = wired();
  const b = current(s);
  assert.equal(b.fns.length, 12);
  assert.equal(new Set(b.fns.map((f) => f.name)).size, 12);
  assert.equal(b.lines, 144);
  assert.equal(b.lookups, 0);
  assert.ok(s.revealed && s.done.includes("twelve"));
});

test("rust-traits: a dyn sink leaves one copy per event type plus one send", () => {
  const s = play(wired(), { type: "design", design: "mixed" });
  const b = current(s);
  assert.deepEqual(b.fns.map((f) => f.name), ["export::<OrderPaid>", "export::<RefundIssued>", "export::<LoginFailed>", "send"]);
  assert.equal(b.lines, 3 * 4 + 8);
  assert.equal(b.lookups, 2);
  assert.ok(s.done.includes("few"));
});

test("rust-traits: all dyn is one function and a lookup per event", () => {
  const s = play(wired(), { type: "design", design: "dyn" });
  assert.equal(current(s).fns.length, 1);
  assert.equal(current(s).lookups, 1002);
  assert.equal(lookups("dyn", 10), 12);
  assert.ok(!s.done.includes("few"), "one lookup per event does not meet the challenge");
});

test("rust-traits: a missing bound fails in the function, with no calls at all", () => {
  const s = play(init(), { type: "toggleBound" });
  assert.equal(current(s).error?.code, "E0599");
  assert.equal(current(s).error?.where, "function");
  assert.equal(current(play(s, { type: "toggleBound" })).error, null);
  // dyn Event names the trait itself, so there is no bound to forget
  assert.equal(current(play(s, { type: "design", design: "dyn" })).error, null);
});

test("rust-traits: a missing impl fails at the call, whatever the dispatch, and one impl fixes it", () => {
  const s = play(init(), { type: "toggleCall", event: "LegacyRow", sink: "S3" });
  for (const d of ["generic", "mixed", "dyn"] as const) assert.equal(build(s.calls, d).error?.code, "E0277");
  assert.equal(current(s).error?.where, "call");
  const fixed = play(s, { type: "toggleImpl" });
  assert.equal(current(fixed).fns.length, 1);
  assert.ok(fixed.done.includes("legacy"));
});

test("rust-traits: an unused generic compiles to nothing, and calls toggle off", () => {
  assert.equal(current(init()).fns.length, 0);
  const one: Action = { type: "toggleCall", event: "OrderPaid", sink: "File" };
  assert.equal(current(play(init(), one)).fns.length, 1);
  assert.equal(current(play(init(), one, one)).fns.length, 0);
  assert.deepEqual(play(wired(), { type: "reset" }), init());
});
