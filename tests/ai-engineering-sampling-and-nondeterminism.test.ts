import { test } from "node:test";
import assert from "node:assert/strict";
import { BATCHES, RUNS, draw, exactOk, factOk, firstSplit, init, near, odds, runAt0, step } from "../src/playgrounds/ai-engineering-sampling-and-nondeterminism/model.ts";

test("sampling: temperature flattens the odds and 0 leaves one token", () => {
  assert.ok(odds(0.3, 1)[0].p > odds(1, 1)[0].p && odds(1, 1)[0].p > odds(2, 1)[0].p);
  assert.deepEqual(odds(0, 1).filter((o) => o.p > 0).length, 1);
  for (const t of [0, 0.5, 1, 2]) assert.ok(Math.abs(odds(t, 0.7).reduce((a, o) => a + o.p, 0) - 1) < 1e-9);
});

test("sampling: top-p cuts the tail and never draws a cut token", () => {
  const o = odds(1, 0.7);
  assert.equal(o.filter((x) => x.kept).length, 2);
  const hits = draw(o, 1000, 3);
  assert.equal(hits[0] + hits[1], 1000);
});

test("sampling: at temperature 0 the grouping of additions changes the winner", () => {
  const winners = new Set(BATCHES.map((b) => Math.sign(near(b).a - near(b).b)));
  assert.ok(winners.has(-1) && winners.has(1));
  for (const b of BATCHES) assert.ok(Math.abs(near(b).a - near(b).b) < 1e-4);
});

test("sampling: 20 identical requests differ, and only the fact test passes them all", () => {
  const s = step(init(), { type: "send" });
  assert.ok(s.answers!.length >= 2 && s.answers!.length <= 4);
  assert.equal(firstSplit(s.answers!), 6);
  const pass = (ok: (t: string) => boolean) => s.answers!.reduce((n, a) => n + (ok(a.text) ? a.runs : 0), 0);
  assert.equal(pass(factOk), RUNS);
  assert.ok(pass(exactOk) < RUNS);
});

test("sampling: a request that always runs alone repeats", () => {
  assert.equal(runAt0(RUNS, true, 4).length, 1);
});
