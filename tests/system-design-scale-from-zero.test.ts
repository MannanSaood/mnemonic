import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bottleneck, boxes, capacities, init, met, step, summary,
  type Action, type Grow, type State,
} from "../src/playgrounds/system-design-scale-from-zero/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const add = (...g: Grow[]): Action[] => g.map((what) => ({ type: "grow", what }));

test("scale from zero: at the start the database is the limit, at 1,000 requests/s", () => {
  assert.deepEqual(bottleneck(init().arch), { tier: "primary", capacity: 1000 });
  assert.equal(capacities(init().arch).web, 1200);
});

test("scale from zero: doubling the web servers first serves nothing more (the predict answer)", () => {
  const s = run(init(), ...add("web"));
  assert.equal(s.moves[0].wasted, true);
  assert.equal(bottleneck(s.arch).capacity, 1000);
  assert.equal(s.moves[0].added, 2);
});

test("scale from zero: a cache hands the limit to the web tier, then web servers do help", () => {
  const s = run(init(), ...add("cache"));
  assert.deepEqual(bottleneck(s.arch), { tier: "web", capacity: 1200 });
  const t = run(s, ...add("web"));
  assert.equal(bottleneck(t.arch).capacity, 2400);
  assert.ok(met(t));
  assert.equal(summary(t).wasted, 0);
  assert.deepEqual(summary(t).path, ["primary", "web"]);
});

test("scale from zero: with a warm cache, writes cap what replicas can give; shards lift the cap", () => {
  const big = { web: 64, cache: 4, shards: 1 };
  const cap = (replicas: number) => bottleneck({ ...big, replicas }).capacity;
  assert.equal(cap(0), 5263);
  assert.equal(cap(1), 6896);
  assert.ok(cap(4) < 10_000, "0.5 units of write per request on every copy: never past 10,000");
  assert.equal(bottleneck({ ...big, replicas: 0, shards: 2 }).capacity, 10_526);
});

test("scale from zero: all three stages can be reached with no wasted box", () => {
  let s = run(init(), ...add("cache", "web"), { type: "next" });
  s = run(s, ...add("web", "web", "shard", "web"));
  assert.ok(met(s));
  s = run(s, { type: "next" });
  assert.equal(s.stage, 2);
  for (let i = 0; i < 12 && !met(s); i++) {
    const t = bottleneck(s.arch).tier;
    s = run(s, ...add(t === "web" ? "web" : t === "cache" ? "cache" : "shard"));
  }
  assert.ok(met(s));
  assert.equal(summary(s).wasted, 0);
  assert.ok(summary(s).path.includes("cache"), "the cache itself becomes the limit on the way");
});

test("scale from zero: next needs the stage met; undo and reset restore; limits hold", () => {
  assert.equal(run(init(), { type: "next" }).stage, 0);
  const s = run(init(), ...add("web", "cache"));
  assert.deepEqual(run(s, { type: "undo" }, { type: "undo" }).arch, init().arch);
  assert.deepEqual(run(s, { type: "reset" }), init());
  assert.equal(run(init(), ...add("web", "web", "web", "web", "web", "web")).moves.length, 5);
  assert.equal(boxes(init().arch), 4, "two web servers, the balancer and the database");
});
