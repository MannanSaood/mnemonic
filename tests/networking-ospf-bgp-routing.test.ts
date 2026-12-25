import { test } from "node:test";
import assert from "node:assert/strict";
import { init, outcome, relation, step, type Action, type State } from "../src/playgrounds/networking-ospf-bgp-routing/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());
const see = (...a: Action[]) => outcome(run(...a).config);
const LONG = ["shop", "north", "alpha", "beta", "south", "pay"];
const SHORT = ["shop", "north", "office", "south", "pay"];

test("routing: relations are seen from both ends", () => {
  assert.equal(relation("shop", "north"), "provider");
  assert.equal(relation("north", "shop"), "customer");
  assert.equal(relation("alpha", "beta"), "peer");
  assert.equal(relation("shop", "pay"), null);
});

test("routing: policy takes the longer way, a shared map the shorter", () => {
  assert.deepEqual(see().path, LONG);
  assert.equal(see().end, "pay");
  assert.deepEqual(see({ type: "rules", value: "map" }).path, SHORT);
});

test("routing: with the peering down the line through the office is not offered", () => {
  const s = run({ type: "predict", value: "short" }, { type: "peering" });
  assert.equal(s.revealed, true);
  const o = outcome(s.config);
  assert.equal(o.end, "lost");
  assert.equal(o.reach.office, "pay", "the office itself still reaches pay");
  assert.equal(o.reach.beta, "pay");
  assert.deepEqual(see({ type: "peering" }, { type: "rules", value: "map" }).path, SHORT);
});

test("routing: a leak pulls traffic through the office although the carriers work", () => {
  assert.deepEqual(see({ type: "leak" }).path, SHORT);
  assert.equal(see({ type: "leak" }).end, "pay");
});

test("routing: the same prefix splits the networks, a more specific one takes all", () => {
  const same = see({ type: "claim", value: "same" });
  assert.equal(same.end, "lab");
  assert.equal(same.reach.south, "pay");
  assert.equal(same.reach.beta, "pay");
  const specific = see({ type: "claim", value: "specific" });
  for (const a of ["shop", "north", "alpha", "beta", "south", "office"] as const) assert.equal(specific.reach[a], "lab", a);
});

test("routing: checking origins drops both claims", () => {
  for (const value of ["same", "specific"] as const) {
    const o = see({ type: "claim", value }, { type: "checked" });
    assert.deepEqual(o.path, LONG);
    assert.equal(o.reach.south, "pay");
  }
});

test("routing: a specific claim wins on the shared map too", () => {
  assert.equal(see({ type: "rules", value: "map" }, { type: "claim", value: "specific" }).end, "lab");
});
