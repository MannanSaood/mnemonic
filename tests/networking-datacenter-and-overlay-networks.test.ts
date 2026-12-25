import { test } from "node:test";
import assert from "node:assert/strict";
import { BEST, copy, COUNTS, init, step, uplinkOf, UPLINKS, type Action, type State } from "../src/playgrounds/networking-datacenter-and-overlay-networks/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const count = (value: number): Action => ({ type: "count", value });

test("datacenter: one connection uses one uplink, whatever its port", () => {
  let s = init();
  const seen = new Set<number>();
  for (let i = 0; i < 20; i++) {
    const c = copy(s.ports, "plain", "parts");
    assert.equal(c.used, 1);
    assert.equal(c.rate, 10);
    seen.add(uplinkOf(s.ports[0], "plain"));
    s = step(s, { type: "redial", index: 0 });
  }
  assert.equal(seen.size, UPLINKS, "other ports reach every uplink");
});

test("datacenter: four connections do not mean four uplinks", () => {
  const s = run(init(), { type: "predict", value: "ten" }, count(4));
  const c = copy(s.ports, "plain", "parts");
  assert.equal(s.revealed, true);
  assert.equal(c.used, 3);
  assert.equal(c.seconds, 160);
});

test("datacenter: with chunks, 16 connections use the whole fabric, equal parts do not", () => {
  const s = run(init(), count(16));
  assert.equal(copy(s.ports, "plain", "parts").seconds, 120);
  assert.equal(copy(s.ports, "plain", "chunks").seconds, BEST);
});

test("datacenter: a tunnel without ports puts everything on one uplink, VXLAN spreads", () => {
  for (const n of COUNTS) assert.equal(copy(run(init(), count(n)).ports, "hidden", "chunks").seconds, 320);
  assert.equal(copy(run(init(), count(16)).ports, "vxlan", "chunks").seconds, BEST);
});

test("datacenter: every connection is on exactly one uplink and no copy beats the best case", () => {
  for (const n of COUNTS) for (const h of ["plain", "vxlan", "hidden"] as const) for (const w of ["parts", "chunks"] as const) {
    const c = copy(run(init(), count(n)).ports, h, w);
    assert.equal(c.links.flat().length, n);
    assert.ok(c.seconds >= BEST);
  }
});

test("datacenter: ports are never used twice, and reset", () => {
  const s = run(init(), count(8), { type: "redial", index: 3 }, count(2), count(16), { type: "redial", index: 99 });
  assert.equal(new Set(s.ports).size, 16);
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(step(s, count(5)), s);
});
