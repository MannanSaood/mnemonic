import { test } from "node:test";
import assert from "node:assert/strict";
import { HOUR_DRIFT, MAX_OFFSET, WORK, canDrift, clock, init, stampOrder, step, type Action, type State } from "../src/playgrounds/distributed-systems-physical-clocks-and-skew/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const save = (server: "a" | "b", value: "on" | "off", more: { stale?: boolean; stepMidway?: boolean } = {}): Action => ({ type: "save", server, value, ...more });

test("clocks: the later save loses when the earlier server's clock is ahead", () => {
  const s = run(init(), save("a", "on"), save("b", "off"));
  assert.equal(s.saves[1].kept, false);
  assert.equal(s.byStamp.value, "on", "the opt-out is gone");
  assert.equal(s.byVersion.value, "off", "the version store has the last save");
  assert.deepEqual(stampOrder(s.saves).map((x) => x.id), [2, 1]);
  assert.deepEqual(s.done, ["lost"]);
});

test("clocks: skew smaller than the gap between saves keeps the order", () => {
  const s = run(init(), { type: "offset", server: "a", ms: 900 }, save("a", "on"), save("b", "off"));
  assert.equal(s.byStamp.value, "off");
});

test("clocks: an hour of drift from perfect sync is enough to lose a save", () => {
  const s = run(init(), { type: "sync" }, { type: "hour" }, save("a", "on"), save("b", "off"));
  assert.equal(s.offset.a - s.offset.b, 2 * HOUR_DRIFT);
  assert.equal(s.saves[1].kept, false);
});

test("clocks: a step in the middle of a save gives a negative wall duration, never a monotonic one", () => {
  const s = run(init(), save("a", "off", { stepMidway: true }));
  assert.equal(s.saves[0].wallMs, WORK - 1500);
  assert.equal(s.saves[0].monoMs, WORK);
  assert.equal(s.offset.a, 0);
  assert.ok(s.done.includes("negative"));
  const slow = run(init(), { type: "offset", server: "b", ms: -2000 }, save("b", "off", { stepMidway: true }));
  assert.equal(slow.saves[0].wallMs, WORK + 2000, "a forward step makes a fast save look slow");
});

test("clocks: a server's own save can lose to its earlier one after the clock steps back", () => {
  const s = run(init(), save("a", "on", { stepMidway: true }), save("a", "off"));
  assert.equal(s.saves[1].kept, false, "one server, still out of order");
});

test("clocks: a stale page is refused out loud by the version store", () => {
  const s = run(init(), { type: "sync" }, save("a", "off"), save("b", "on", { stale: true }));
  assert.equal(s.saves[1].accepted, false);
  assert.equal(s.byVersion.value, "off");
  assert.equal(s.byStamp.value, "on", "the timestamp store lets it overwrite");
  assert.ok(s.done.includes("conflict"));
});

test("clocks: offsets stay in range and the clock prints", () => {
  let s = run(init(), { type: "offset", server: "a", ms: 99999 });
  assert.equal(s.offset.a, MAX_OFFSET);
  assert.equal(canDrift(s), false);
  assert.equal(step(s, { type: "hour" }), s);
  assert.equal(clock(init().t + 1500), "09:00:01.500");
  s = run(s, { type: "reset" });
  assert.deepEqual(s, init());
});
