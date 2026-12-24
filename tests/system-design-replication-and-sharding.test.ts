import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAPACITY, SHARDS, fits, hottest, init, machines, shardLoads, shares, step, verdict,
  type Action, type Key, type State, type Traffic,
} from "../src/playgrounds/system-design-replication-and-sharding/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const cfg = (shards: number, replicas: number, key: Key) => ({ shards, replicas, key });
const anyFit = (key: Key, t: Traffic) => SHARDS.some((n) => [0, 1, 2, 3, 4].some((r) => fits(cfg(n, r, key), t)));

test("replication and sharding: replicas leave every machine with all 2,400 writes (the predict answer)", () => {
  const s = run(init(), { type: "replicas", by: 1 }, { type: "replicas", by: 1 });
  const [l] = shardLoads(s, s.traffic);
  assert.equal(l.writes, 2400);
  assert.equal(l.readsEach, 500);
  assert.equal(verdict(s, s.traffic), "writes");
  assert.ok(s.sawReplica);
  assert.ok(![0, 1, 2, 3, 4].some((r) => fits(cfg(1, r, "account"), "writes")));
});

test("replication and sharding: replicas alone do carry the read-heavy traffic", () => {
  assert.equal(shardLoads(cfg(1, 0, "account"), "reads")[0].load, 3400);
  assert.equal(shardLoads(cfg(1, 4, "account"), "reads")[0].load, 1000);
  assert.ok(fits(cfg(1, 4, "account"), "reads"));
});

test("replication and sharding: shards by account divide the writes and fit", () => {
  const l = shardLoads(cfg(4, 1, "account"), "writes");
  assert.ok(Math.abs(sum(l.map((x) => x.writes)) - 2400) < 4);
  assert.ok(l.every((x) => x.load <= CAPACITY), JSON.stringify(l));
});

test("replication and sharding: region and day keys leave a hot shard at any size", () => {
  assert.ok(!anyFit("region", "writes"));
  assert.ok(!anyFit("day", "writes"));
  const l = shardLoads(cfg(8, 4, "day"), "writes");
  assert.equal(l[hottest(l)].writes, 2400);
  assert.equal(l.filter((x) => x.writes === 0).length, 7);
  assert.equal(verdict(cfg(8, 4, "region"), "writes"), "hot");
  assert.ok(shardLoads(cfg(8, 0, "region"), "writes").filter((x) => x.load === 0).length === 5, "3 values use 3 shards");
});

test("replication and sharding: one huge account defeats account_id; splitting it works and costs reads", () => {
  assert.ok(!anyFit("account", "whale"));
  assert.equal(verdict(cfg(8, 4, "account"), "whale"), "hot");
  assert.ok(fits(cfg(8, 1, "split"), "whale"));
  const plain = sum(shardLoads(cfg(8, 0, "account"), "whale").map((x) => x.reads));
  const split = sum(shardLoads(cfg(8, 0, "split"), "whale").map((x) => x.reads));
  assert.ok(Math.abs(plain - 1500) < 6);
  assert.ok(split > 3 * plain, "its reads now ask all 8 shards");
});

test("replication and sharding: shares add up, best size is remembered, limits and reset", () => {
  assert.ok(Math.abs(sum(shares(0.4)) - 1) < 1e-9);
  const s = run(init(), { type: "shards", value: 8 }, { type: "replicas", by: 1 }, { type: "shards", value: 4 });
  assert.equal(s.solved.writes, 8);
  assert.equal(machines(s), 8);
  assert.equal(run(init(), { type: "replicas", by: -1 }).replicas, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
