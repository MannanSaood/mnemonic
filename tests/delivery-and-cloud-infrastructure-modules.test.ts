import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGES, goal, init, links, preset, riskyRuns, run, states, step } from "../src/playgrounds/delivery-and-cloud-infrastructure-modules/model.ts";
const [dns, release, grow] = CHANGES;

test("in one state a DNS edit has all twelve resources and all data in reach", () => {
  const r = run(preset("one"), dns, 5);
  assert.equal(r.inReach.length, 12); assert.equal(r.precious, 4); assert.equal(r.seconds, 60);
  assert.deepEqual(r.waiting, ["data", "app"]);
  assert.equal(riskyRuns(preset("one")), 550);
});
test("a split by pace keeps the data out of the frequent runs with few links", () => {
  const b = preset("pace");
  assert.equal(run(b, release, 5).precious, 0); assert.equal(run(b, dns, 5).inReach.length, 4);
  assert.equal(run(b, grow, 5).precious, 4);
  assert.equal(riskyRuns(b), 0); assert.equal(links(b), 6); assert.equal(goal(b), false);
});
test("moving one resource reaches the goal, and one state each does not", () => {
  const s = step(step(init(), { type: "preset", value: "pace" }), { type: "move", id: "record", to: "C" });
  assert.equal(links(s.border), 6);
  const t = step(step(init(), { type: "preset", value: "pace" }), { type: "move", id: "balancer", to: "A" });
  assert.equal(links(t.border), 5); assert.equal(goal(t.border), true);
  assert.equal(states(preset("each")), 12); assert.equal(links(preset("each")), 11);
});
test("a change in one state reveals the prediction", () => {
  assert.equal(step(init(), { type: "change", id: "dns" }).seenOne, true);
});
