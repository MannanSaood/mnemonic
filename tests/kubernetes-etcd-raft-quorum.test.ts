import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, commitMs, fullAfter, hasQuorum, health, historyMb, init, step, type Config, type Member } from "../src/playgrounds/kubernetes-etcd-raft-quorum/model.ts";

const conf = (members: Member[], patch: Partial<Config> = {}): Config => ({ members, writes: "change", compaction: true, ...patch });

test("etcd: one of three may fail, two may not", () => {
  assert.ok(hasQuorum(conf(["up", "up", "down"])));
  assert.equal(health(conf(["up", "down", "down"])), "frozen");
  assert.equal(commitMs(conf(["up", "down", "down"])), null);
});

test("etcd: a write waits for the slowest member of the fastest majority", () => {
  assert.equal(commitMs(conf(["up", "up", "slow"])), 4);
  assert.equal(commitMs(conf(["up", "slow", "slow"])), 120);
  assert.equal(commitMs(conf(["up", "up", "up", "slow", "slow"])), 4);
  assert.equal(commitMs(conf(["up", "slow", "down"])), 120, "a lost member makes the slow one count");
});

test("etcd: a chatty controller fills the quota unless the history is compacted", () => {
  const chatty = conf(["up", "up", "up"], { writes: "check" });
  assert.equal(historyMb(chatty), 300);
  assert.equal(fullAfter({ ...chatty, compaction: false }), 33);
  assert.equal(fullAfter(conf(["up", "up", "up"], { compaction: false })), null);
});

test("etcd: changing the number keeps the members, challenges and reset", () => {
  let s = step(init(), { type: "predict", value: "none" });
  for (const index of [1, 2]) s = step(s, { type: "member", index, to: "down" });
  assert.equal(health(s.config), "frozen");
  s = step(s, { type: "size", n: 5 });
  assert.deepEqual(s.config.members, ["up", "down", "down", "up", "up"]);
  assert.ok(challengeDone(s, "two") && !challengeDone(s, "full"));
  s = step(step(s, { type: "member", index: 1, to: "up" }), { type: "member", index: 2, to: "up" });
  s = step(step(s, { type: "writes", writes: "check" }), { type: "compaction" });
  assert.ok(challengeDone(s, "full"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
