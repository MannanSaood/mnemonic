import { test } from "node:test";
import assert from "node:assert/strict";
import { START, cost, init, revealed, run, step, type Setup } from "../src/playgrounds/performance-ebpf-networking/model.ts";

const at = (p: Partial<Setup>) => run({ ...START, ...p });

test("xdp: ten rules are fine, 5,000 rules take the host down", () => {
  assert.equal(at({}).served, 1);
  const r = at({ count: 5000 });
  assert.equal(Math.round(r.served * 100), 3);
  assert.ok(at({ count: 5000, flood: 0 }).demand > 4); // even without a flood
});

test("xdp: a drop in the driver costs the same for any list and survives the large flood", () => {
  assert.equal(at({ place: "xdp", count: 10 }).flood, at({ place: "xdp", count: 5000 }).flood);
  assert.ok(Math.abs(at({ place: "xdp" }).flood - 0.4) < 1e-9);
  assert.equal(at({ place: "xdp", count: 5000, flood: 8 }).served, 1);
});

test("xdp: a set is one lookup and still fails at the large flood", () => {
  assert.equal(at({ place: "set", count: 5000 }).served, 1);
  assert.ok(at({ place: "set", count: 5000, flood: 8 }).served < 0.5);
});

test("xdp: generic mode saves next to nothing against a set", () => {
  assert.equal(cost({ ...START, place: "generic" }, true), cost({ ...START, place: "set" }, true));
});

test("xdp: ignoring packets in the service is the worst short-list choice", () => {
  assert.ok(at({ place: "app" }).served < 0.5);
});

test("xdp: playing the first scenario", () => {
  let s = step(init(), { type: "guess", value: "worse" });
  assert.ok(!revealed(s));
  s = step(s, { type: "set", value: { count: 5000 } });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", value: "helps" }).guess, "worse");
});
