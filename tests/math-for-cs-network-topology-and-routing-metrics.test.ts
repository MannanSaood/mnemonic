import { test } from "node:test";
import assert from "node:assert/strict";
import { SERVERS, flows, init, network, rate, step, type Kind } from "../src/playgrounds/math-for-cs-network-topology-and-routing-metrics/model.ts";

const KINDS: Kind[] = ["tree", "grid", "spine1", "spine2", "spine4"];

test("topology: every route uses cables that exist and joins the right racks", () => {
  for (const kind of KINDS) {
    const net = network(kind), ok = new Set(net.links.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));
    for (const [a, b] of flows("all")) {
      const path = net.route(a, b);
      for (let i = 1; i < path.length; i++) assert.ok(ok.has(`${path[i - 1]}>${path[i]}`), `${kind} ${path}`);
      assert.equal(new Set(path).size, path.length);
    }
  }
});

test("topology: hottest cable when everyone sends to everyone", () => {
  assert.deepEqual(KINDS.map((k) => rate(k, "all").hottest), [1024, 256, 240, 120, 63]);
  assert.equal(rate("spine4", "all").where, "server");
});

test("topology: length and number of switches do not predict the load", () => {
  assert.deepEqual(KINDS.map((k) => rate(k, "all").longest), [10, 8, 4, 4, 4]);
  assert.deepEqual(KINDS.map((k) => rate(k, "all").switches), [31, 16, 17, 18, 20]);
});

test("topology: no network helps if all send to one server", () => {
  for (const k of KINDS) assert.equal(rate(k, "one").hottest, SERVERS - 1);
});

test("topology: the answer opens on the grid", () => {
  assert.equal(step(init(), { type: "kind", value: "grid" }).revealed, true);
  assert.equal(step(init(), { type: "kind", value: "spine2" }).revealed, false);
});
