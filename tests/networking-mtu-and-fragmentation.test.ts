import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMON, found, halfway, init, LARGE, PLAIN_PING, SITES, SMALL, step, transfer, type Action, type Fix, type Site, type State } from "../src/playgrounds/networking-mtu-and-fragmentation/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const REPORT: Action = { type: "report", bytes: LARGE };

test("mtu: ping passes, the report delivers nothing", () => {
  const s = run(init(), { type: "predict", value: "nothing" }, { type: "ping", size: PLAIN_PING }, REPORT);
  assert.equal(s.pings[0].result, "reply");
  assert.equal(s.transfer!.got, 0);
  assert.equal(s.transfer!.resent, 6);
  assert.equal(s.revealed, true);
  assert.equal(run(init(), { type: "report", bytes: SMALL }).transfer!.got, SMALL);
});

test("mtu: halving finds every limit in at most 11 pings", () => {
  for (const site of Object.keys(SITES) as Site[]) {
    let s = run(init(), { type: "site", value: site });
    while (!found(s)) s = step(s, { type: "ping", size: halfway(s) });
    assert.equal(s.low, SITES[site]);
    assert.ok(s.pings.length <= 11, `${site}: ${s.pings.length}`);
  }
});

test("mtu: the common sizes narrow it to one step quickly", () => {
  const s = COMMON.reduce((n, size) => step(n, { type: "ping", size }), init());
  assert.equal(s.low, 1420);
  assert.equal(s.high, 1450);
  assert.deepEqual(s.pings.map((p) => p.result), ["silence", "silence", "reply", "reply"]);
});

test("mtu: with ICMP let through one ping tells the limit", () => {
  const s = run(init(), { type: "fix", value: "icmp" }, { type: "ping", size: 1500 });
  assert.equal(s.pings[0].result, "told");
  assert.equal(found(s), true);
  assert.equal(s.low, 1420);
});

test("mtu: every fix delivers, clamp is fastest, ICMP costs one round trip, probing seconds", () => {
  const by = (f: Fix) => transfer(1420, f, LARGE);
  for (const f of ["icmp", "clamp", "probe"] as const) assert.equal(by(f).got, LARGE);
  assert.equal(by("clamp").dropped, 0);
  assert.equal(by("icmp").ms - by("clamp").ms, 40);
  assert.ok(by("probe").ms > 3000 && by("probe").ms < 5000);
  for (const f of ["icmp", "clamp", "probe"] as const) for (const m of Object.values(SITES)) assert.ok(transfer(m, f, LARGE).packet <= m);
  const s = (["icmp", "clamp", "probe"] as const).reduce((n, value) => run(n, { type: "fix", value }, REPORT), init());
  assert.deepEqual(s.worked, ["icmp", "clamp", "probe"]);
});

test("mtu: another site is a new unknown, reset starts over", () => {
  const s = run(init(), { type: "ping", size: 1420 }, { type: "site", value: "shop" });
  assert.equal(s.pings.length, 0);
  assert.equal(run(s, { type: "ping", size: 1492 }).low, 1492);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
