import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATS, goals, httpHead, init, initialConfig, simulate, step, streamFor,
  type Action, type Config, type State,
} from "../src/playgrounds/layers-and-encapsulation/model.ts";

const cfg = (p: Partial<Config>): Config => ({ ...initialConfig(), ...p });
const sim = (p: Partial<Config>) => simulate(cfg(p));
const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const last = (s: State) => s.runs[s.runs.length - 1];
const send: Action = { type: "send" };

test("layers: every frame adds up exactly, header by header", () => {
  for (const transport of ["tcp", "udp"] as const)
    for (const ip of ["v4", "v6"] as const)
      for (const path of ["lan", "jumbo"] as const)
        for (const body of [180, 900, 3000, 12000] as const) {
          const r = sim({ transport, ip, path, body });
          for (const p of r.packets) {
            const sum = CATS.reduce((a, k) => a + p.bytes[k], 0);
            assert.equal(sum, p.frame, "categories add up to the frame");
            assert.ok(p.ipSize <= r.linkMtu, "no packet exceeds the link MTU");
            assert.equal(p.frame, Math.max(64, p.ipSize + 18), "Ethernet adds 14 + 4, padded to 64");
          }
          assert.equal(r.byCat.body, body, "every JSON byte is carried exactly once");
        }
});

test("layers: header sizes match the RFCs", () => {
  const r = sim({ body: 3000 });
  const first = r.packets[0];
  assert.equal(first.bytes.l3, 20, "IPv4 header 20");
  assert.equal(first.bytes.l4, 32, "TCP 20 + 12 timestamps");
  assert.equal(first.bytes.l2, 18, "Ethernet 14 + FCS 4");
  assert.equal(sim({ body: 3000, ip: "v6" }).packets[0].bytes.l3, 40, "IPv6 header 40");
  const u = sim({ body: 180, transport: "udp" });
  assert.equal(u.packets[0].bytes.l4, 8, "UDP header 8");
  assert.equal(u.packets[0].ipSize, 20 + 8 + 180);
  const tls = streamFor(cfg({ body: 180 }));
  assert.equal(tls.filter((s) => s.cat === "tls").reduce((a, s) => a + s.len, 0), 22, "TLS 1.3 record: 5 + 1 + 16");
  const http = streamFor(cfg({ body: 180, scheme: "http" }));
  assert.equal(http.reduce((a, s) => a + s.len, 0), httpHead(180).length + 180);
});

test("layers: MSS is the MTU minus IP and TCP headers; segments carry 12 bytes less", () => {
  assert.equal(sim({}).mss, 1460);
  assert.equal(sim({}).payloadPerPacket, 1448);
  assert.equal(sim({ ip: "v6" }).mss, 1440);
  assert.equal(sim({ path: "jumbo" }).mss, 8960);
  assert.equal(sim({ path: "tunnel", clamp: true }).mss, 1360);
  assert.equal(sim({ path: "tunnel", clamp: true, ip: "v6" }).mss, 1340);
});

test("layers: the first predict, 12 KB over HTTPS and 1500-byte Ethernet, is 9 frames", () => {
  const s = run(init(), send);
  const r = last(s);
  assert.equal(r.frames, 9);
  assert.equal(r.tlsRecords, 1);
  assert.equal(r.packets.slice(0, 8).every((p) => p.ipSize === 1500), true, "eight full 1500-byte packets");
  assert.ok(r.bodyShare > 0.92 && r.bodyShare < 0.93);
  assert.equal(r.outcome, "delivered");
});

test("layers: small messages are mostly headers; jumbo frames cut the overhead", () => {
  const small = sim({ body: 180 });
  assert.equal(small.frames, 1);
  assert.ok(small.bodyShare < 0.35, "a 180 B event is about one third JSON");
  const jumbo = sim({ path: "jumbo" });
  assert.equal(jumbo.frames, 2);
  assert.ok(jumbo.bodyShare > 0.95);
  assert.ok(sim({ ip: "v6" }).frameBytes > sim({}).frameBytes, "IPv6 headers are 20 bytes bigger per packet");
});

test("layers: a UDP datagram bigger than the MTU is fragmented by IP, and only fragment 1 has the UDP header", () => {
  const r = sim({ transport: "udp", body: 3000 });
  assert.equal(r.frames, 3);
  assert.deepEqual(r.packets.map((p) => p.data), [1480, 1480, 48], "IPv4 fragments carry multiples of 8");
  assert.equal(r.packets[0].bytes.l4, 8);
  assert.equal(r.packets[1].bytes.l4, 0);
  assert.deepEqual(r.packets.map((p) => p.fragment?.of), [3, 3, 3]);
  const v6 = sim({ transport: "udp", body: 3000, ip: "v6" });
  assert.deepEqual(v6.packets.map((p) => p.bytes.l3), [48, 48, 48], "IPv6 adds an 8-byte Fragment header");
  assert.equal(v6.packets[0].data, 1448);
  assert.equal(sim({ transport: "udp", body: 900 }).frames, 1);
});

test("layers: on the tunnel with ICMP blocked, the small webhook arrives and the large one hangs (the black hole)", () => {
  const small = sim({ path: "tunnel", body: 900 });
  assert.equal(small.outcome, "delivered");
  assert.ok(small.packets[0].ipSize <= 1400);
  const big = sim({ path: "tunnel", body: 3000 });
  assert.equal(big.outcome, "hung");
  assert.equal(big.icmp, "blocked");
  assert.equal(big.tooBig, 2);
  assert.deepEqual(big.packets.map((p) => p.fate), ["dropped", "dropped", "held"], "the small tail arrives but waits behind the hole");
  assert.equal(big.sendsOfFirstDropped, 8, "200 ms doubling: 7 resends fit in 30 s");
  let s = run(init(), send, { type: "path", path: "tunnel" }, { type: "body", body: 900 }, send, { type: "body", body: 3000 }, send);
  assert.equal(goals(s.runs).hole, true);
  assert.equal(goals(s.runs).fixed, false);
  s = run(s, { type: "clamp" }, send);
  assert.equal(last(s).outcome, "delivered");
  assert.equal(goals(s.runs).fixed, true);
});

test("layers: letting ICMP in repairs it with one extra round trip; clamping avoids the drop entirely", () => {
  const r = sim({ path: "tunnel", body: 3000, icmpBlocked: false });
  assert.equal(r.outcome, "late");
  assert.equal(r.icmp, "delivered");
  assert.equal(r.extraRtts, 1);
  assert.ok(r.packets.filter((p) => p.fate === "resent").every((p) => p.ipSize <= 1400));
  assert.ok(r.sent > r.frames, "the dropped packets were sent and wasted");
  const c = sim({ path: "tunnel", body: 3000, clamp: true });
  assert.equal(c.outcome, "delivered");
  assert.equal(c.tooBig, 0);
  assert.equal(Math.max(...c.packets.map((p) => p.ipSize)), 1400);
  const v6 = sim({ path: "tunnel", body: 3000, clamp: true, ip: "v6" });
  assert.equal(v6.outcome, "delivered");
  assert.equal(Math.max(...v6.packets.map((p) => p.ipSize)), 1400);
});

test("layers: the tunnel scenario is TCP-only; wrap and unwrap stay in range; reset clears", () => {
  let s = run(init(), { type: "path", path: "tunnel" }, { type: "transport", transport: "udp" });
  assert.equal(s.cfg.path, "lan");
  s = run(s, { type: "transport", transport: "udp" }, { type: "path", path: "tunnel" });
  assert.equal(s.cfg.transport, "tcp");
  s = run(s, send);
  assert.equal(s.level, 0);
  s = run(s, { type: "unwrap" });
  assert.equal(s.level, 0);
  for (let i = 0; i < 6; i++) s = step(s, { type: "wrap" });
  assert.equal(s.level, 4);
  s = run(s, { type: "body", body: 12000 }, { type: "path", path: "jumbo" }, send);
  assert.equal(goals(s.runs).efficient, true);
  assert.equal(goals(s.runs).split, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
