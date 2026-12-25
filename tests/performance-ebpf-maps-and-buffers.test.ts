import { test } from "node:test";
import assert from "node:assert/strict";
import { START, explain, init, revealed, room, simulate, status, step, type Setup } from "../src/playgrounds/performance-ebpf-maps-and-buffers/model.ts";

const run = (p: Partial<Setup> = {}) => simulate({ ...START, ...p });

test("ring buffer: the small ring loses most of a short deploy", () => {
  const r = run();
  assert.equal(r.produced, 20_000);
  assert.equal(room(START), 1024);
  assert.equal(r.lost + r.stored, 20_000);
  assert.equal(r.lost, 13_976 + 10); // the last read of 10 leaves room that nobody fills
});

test("ring buffer: a larger ring saves the short deploy and not the long one", () => {
  assert.equal(run({ ring: 4096 }).lost, 0);
  assert.ok(run({ ring: 4096, burst: 30 }).lost > 70_000);
});

test("ring buffer: small records do what a larger ring does", () => {
  assert.equal(run({ ring: 1024, rec: 64 }).lost, 0);
  assert.ok(run({ ring: 1024 }).lost > 0);
  assert.ok(run({ ring: 1024, rec: 64, burst: 30 }).lost > 0);
});

test("ring buffer: a reader faster than the producer never loses", () => {
  for (const ring of [256, 1024, 4096] as const) for (const burst of [5, 30] as const) assert.equal(run({ ring, burst, reader: "batch" }).lost, 0);
});

test("ring buffer: without a counter the agent reports no problem", () => {
  assert.match(status(START, run()), /no errors/);
  assert.match(status({ ...START, counted: true }, run()), /lost$/);
  assert.match(explain(START, run()), /full after 0\.3 seconds/);
});

test("ring buffer: playing the scenarios", () => {
  let s = step(init(), { type: "guess", value: "new" });
  assert.ok(!revealed(s));
  s = step(s, { type: "run" });
  assert.ok(revealed(s) && s.ran);
  s = step(s, { type: "set", value: { reader: "batch" } });
  assert.ok(!s.ran);
  assert.equal(step(s, { type: "reset" }).runs, 0);
});
