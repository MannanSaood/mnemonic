import { test } from "node:test";
import assert from "node:assert/strict";
import {
  A_IP, B_IP, contains, init, nextHop, ping, range, shared, size, step, toInt, toIp, type Action, type State,
} from "../src/playgrounds/networking-ip-addressing-and-cidr/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const now = (s: State) => ping(s.aBits, s.bBits, s.target).outcome;

test("cidr: ranges and sizes", () => {
  assert.equal(size(24), 256);
  assert.equal(size(22), 1024);
  const r = range(A_IP, 23);
  assert.deepEqual([toIp(r.first), toIp(r.last)], ["10.20.4.0", "10.20.5.255"]);
  assert.equal(toIp(toInt("255.255.255.255")), "255.255.255.255");
  assert.equal(contains("10.0.1.5", 24, "10.0.2.9"), false);
});

test("cidr: the opening ping arrives and its answer does not", () => {
  const s = run(init(), { type: "predict", value: "half" }, { type: "ping" });
  assert.equal(now(s), "lost-back");
  assert.equal(nextHop(B_IP, s.bBits, A_IP), "none");
  assert.equal(s.revealed, true);
  assert.equal(run(s, { type: "predict", value: "works" }).prediction, "half", "locked after the reveal");
});

test("cidr: matching the prefixes fixes it, and moving a border clears the old result", () => {
  let s = run(init(), { type: "ping" }, { type: "b", bits: 23 });
  assert.equal(s.sent, false);
  s = run(s, { type: "ping" });
  assert.equal(now(s), "answered");
});

test("cidr: a prefix that is too long on orders still works through the router", () => {
  const s = run(init(), { type: "a", bits: 24 }, { type: "b", bits: 23 }, { type: "ping" });
  const r = ping(s.aBits, s.bBits, "B");
  assert.equal(r.out.hop, "router");
  assert.equal(r.back?.hop, "direct");
  assert.equal(r.outcome, "answered");
});

test("cidr: a prefix that is too short looks for a remote host on the local link", () => {
  const far = run(init(), { type: "target", target: "far" }, { type: "ping" });
  assert.equal(now(far), "answered");
  const s = run(far, { type: "a", bits: 16 }, { type: "ping" });
  assert.equal(now(s), "lost-out");
  assert.equal(ping(16, 24, "far").out.hop, "direct");
  assert.equal(ping(20, 24, "far").outcome, "lost-out");
  assert.equal(ping(21, 24, "far").outcome, "answered");
});

test("cidr: overlap blocks peering whatever the smaller range is", () => {
  let s = init();
  assert.equal(shared(s.start, s.peerBits), 4096);
  s = run(s, { type: "start", start: "10.21.0.0" });
  assert.equal(shared(s.start, s.peerBits), 0);
  s = run(s, { type: "peerBits", bits: 15 });
  assert.equal(shared(s.start, s.peerBits), 65536, "10.21.0.0/15 starts at 10.20.0.0");
  assert.equal(shared("10.24.0.0", 13), 0);
  assert.equal(shared("10.24.0.0", 12), 65536);
});

test("cidr: values are clamped and reset restores the start", () => {
  const s = run(init(), { type: "a", bits: 99 }, { type: "peerBits", bits: 1 });
  assert.equal(s.aBits, 28);
  assert.equal(s.peerBits, 12);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
