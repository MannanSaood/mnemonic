import { test } from "node:test";
import assert from "node:assert/strict";
import { init, lookup, MAX_ROUTES, parseAddr, parsePrefix, step, TTL, visits, type Action, type State, type Trip } from "../src/playgrounds/networking-forwarding-and-routing-table/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const send: Action = { type: "send" };
const add = (value: string, via: "core" | "cloud" | "internet" | "discard"): Action[] => [{ type: "newPrefix", value }, { type: "newVia", value: via }, { type: "add" }];

test("forwarding: the /24 at the bottom wins, although two rows above it match", () => {
  const { trip } = run(init(), send);
  assert.equal(trip!.end, "new");
  assert.equal(trip!.matched, 3);
  assert.equal(trip!.first!.prefix, "0.0.0.0/0");
  assert.deepEqual(trip!.hops.map((h) => h.router), ["edge", "cloud"]);
});

test("forwarding: the order of the table changes nothing", () => {
  for (const dst of ["10.20.7.9", "10.20.3.5", "198.51.100.20"]) {
    const a: Trip = run(init(), { type: "dst", value: dst }, send).trip!;
    const b: Trip = run(init(), { type: "dst", value: dst }, { type: "reverse" }, send).trip!;
    assert.deepEqual(a.hops, b.hops);
  }
});

test("forwarding: a /32 pulls one host back and leaves its neighbour alone", () => {
  const s = run(init(), ...add("10.20.7.9/32", "core"));
  assert.equal(run(s, send).trip!.end, "old");
  assert.equal(run(s, { type: "dst", value: "10.20.7.40" }, send).trip!.end, "new");
});

test("forwarding: without the subnet at cloud the packet loops until the TTL is used up", () => {
  const { trip } = run(init(), { type: "attach", on: false }, send);
  assert.equal(trip!.end, "ttl");
  assert.equal(trip!.hops.length, TTL);
  assert.equal(visits(trip!, "edge"), 32);
  assert.equal(visits(trip!, "cloud"), 32);
  assert.equal(trip!.hops.at(-1)!.ttl, 1);
});

test("forwarding: an address that the /8 covers and nobody owns also loops, and a discard route ends it", () => {
  const s = run(init(), { type: "dst", value: "10.99.0.1" });
  assert.equal(run(s, send).trip!.end, "ttl");
  const fixed = run(s, ...add("10.99.0.0/16", "discard"), send).trip!;
  assert.equal(fixed.end, "discarded");
  assert.equal(fixed.hops.length, 1);
});

test("forwarding: removing routes falls back to shorter ones, then to none", () => {
  let s = run(init(), { type: "remove", prefix: "10.20.7.0/24" });
  assert.equal(run(s, send).trip!.end, "old");
  s = run(s, { type: "remove", prefix: "10.0.0.0/8" });
  assert.equal(run(s, send).trip!.end, "lost");
  s = run(s, { type: "remove", prefix: "0.0.0.0/0" });
  assert.equal(run(s, send).trip!.end, "noroute");
  assert.equal(run(init(), { type: "dst", value: "198.51.100.20" }, send).trip!.end, "outside");
});

test("forwarding: input is checked, the same prefix is replaced, and edits clear the old trip", () => {
  assert.equal(parseAddr("10.20.7.256"), null);
  assert.equal(parseAddr("10.20.7"), null);
  assert.equal(parsePrefix("10.0.0.0/33"), null);
  assert.equal(lookup([{ prefix: "255.0.0.0/8", via: "core" }], parseAddr("255.1.2.3")!)!.via, "core");
  assert.ok(run(init(), ...add("10.20.7.9/24", "core")).problem);
  assert.ok(run(init(), { type: "dst", value: "db" }, send).problem);
  const s = run(init(), send, ...add("10.20.7.0/24", "core"));
  assert.equal(s.routes.length, 3);
  assert.equal(s.trip, null);
  assert.equal(run(s, send).trip!.end, "old");
  let full = init();
  for (let i = 0; i < 5; i++) full = run(full, ...add(`10.${i}.0.0/16`, "core"));
  assert.equal(full.routes.length, MAX_ROUTES);
  assert.ok(full.problem);
});
