// Layers and encapsulation playground: one webhook, wrapped layer by layer into frames.
//
// After this, the reader can answer: how many bytes and packets does my request really become,
// and why does a large request hang on a path where a small one works? (Every layer adds its own
// header: HTTP, a TLS record, TCP, IP, Ethernet. TCP cuts the stream to fit the MSS learned at
// connect time; if a hop in the middle has a smaller MTU and its ICMP "too big" reply is blocked,
// full-size packets vanish while small ones pass. Clamping the MSS at that hop fixes it.)
//
// The reader picks a JSON body size, HTTPS or HTTP, TCP or UDP, IPv4 or IPv6 and a path (plain
// 1500-byte Ethernet, 9000-byte jumbo frames, or a 1400-byte IPsec tunnel in the middle), then
// sends. Every byte is accounted for per layer, using the header sizes from the RFCs:
//   Ethernet II header 14 + FCS 4 (IEEE 802.3), minimum frame 64 bytes (shorter ones are padded)
//   IPv4 20 without options (RFC 791), IPv6 40 fixed (RFC 8200), IPv6 Fragment header 8
//   TCP 20 + 12 for the timestamps option Linux sends on every segment (RFC 9293, RFC 7323)
//   UDP 8 (RFC 768)
//   TLS 1.3 record with AES-GCM: 5 header + 1 inner content type + 16 tag; at most 16384
//   plaintext bytes per record (RFC 8446)
// Plain state + pure functions, so it is tested without a browser.

export type Body = 180 | 900 | 3000 | 12000;
export const BODIES: Body[] = [180, 900, 3000, 12000];
export type Scheme = "https" | "http";
export type Transport = "tcp" | "udp";
export type Ip = "v4" | "v6";
export type PathKind = "lan" | "jumbo" | "tunnel";

export interface Config {
  body: Body;
  scheme: Scheme;
  transport: Transport;
  ip: Ip;
  path: PathKind;
  /** The sender's firewall drops inbound ICMP (only matters on the tunnel path). */
  icmpBlocked: boolean;
  /** The tunnel router rewrites the MSS in SYNs to fit the tunnel. */
  clamp: boolean;
}

/* ---------------- header sizes ---------------- */

export const ETH_HEADER = 14;
export const ETH_FCS = 4;
export const ETH_MIN_FRAME = 64;
/** Preamble + start delimiter (8) and the inter-frame gap (12): on the wire, not in the frame. */
export const ETH_WIRE_EXTRA = 20;
export const IP_HEADER: Record<Ip, number> = { v4: 20, v6: 40 };
export const IPV6_FRAG_HEADER = 8;
export const TCP_HEADER = 20;
export const TCP_TIMESTAMPS = 12;
export const UDP_HEADER = 8;
export const TLS_RECORD_HEADER = 5;
export const TLS_RECORD_TRAILER = 17; // 1-byte inner content type + 16-byte AEAD tag
export const TLS_MAX_PLAINTEXT = 16384;

export const LINK_MTU: Record<PathKind, number> = { lan: 1500, jumbo: 9000, tunnel: 1500 };
export const TUNNEL_MTU = 1400;
export const pathMtu = (p: PathKind) => (p === "tunnel" ? TUNNEL_MTU : LINK_MTU[p]);

/** Client timeout for one webhook, and the minimum RTO Linux starts from. */
export const CLIENT_TIMEOUT_MS = 30_000;
export const RTO_MIN_MS = 200;

/* ---------------- the application message ---------------- */

const SIG = "9f2c4be07a51d3386e0f4b7c1d92a6e5b08c3f71e4a2d95c6b13f80e7d4a2c19";

/** The HTTP/1.1 request head the webhook sender writes before the JSON body. */
export function httpHead(body: number): string {
  return [
    "POST /v1/webhooks HTTP/1.1",
    "Host: hooks.partner.example",
    "User-Agent: payouts-notifier/2.3",
    "Content-Type: application/json",
    `Content-Length: ${body}`,
    "Idempotency-Key: evt_01HZX3K9Q2V7M4T8R6N1C5B0YA",
    `Webhook-Signature: t=1764417600,v1=${SIG}`,
    "",
    "",
  ].join("\r\n");
}

/** Byte categories, from the innermost out. */
export type Cat = "body" | "http" | "tls" | "l4" | "l3" | "l2";
export const CATS: Cat[] = ["body", "http", "tls", "l4", "l3", "l2"];
export const CAT_NAME: Record<Cat, string> = {
  body: "JSON body", http: "HTTP head", tls: "TLS record", l4: "TCP/UDP header", l3: "IP header", l2: "Ethernet header + FCS",
};

interface Span { cat: Cat; len: number }

/** The byte stream TCP (or the UDP datagram) carries, as labelled spans in order. */
export function streamFor(c: Config): Span[] {
  if (c.transport === "udp") return [{ cat: "l4", len: UDP_HEADER }, { cat: "body", len: c.body }];
  const app: Span[] = [{ cat: "http", len: httpHead(c.body).length }, { cat: "body", len: c.body }];
  if (c.scheme === "http") return app;
  // Cut the plaintext into records of at most 16 KiB, each wrapped in header + trailer.
  const out: Span[] = [];
  let left = app.map((s) => ({ ...s }));
  while (left.length) {
    out.push({ cat: "tls", len: TLS_RECORD_HEADER });
    let room = TLS_MAX_PLAINTEXT;
    while (room > 0 && left.length) {
      const take = Math.min(room, left[0].len);
      out.push({ cat: left[0].cat, len: take });
      left[0].len -= take;
      room -= take;
      if (left[0].len === 0) left = left.slice(1);
    }
    out.push({ cat: "tls", len: TLS_RECORD_TRAILER });
  }
  return out;
}

const total = (ss: Span[]) => ss.reduce((a, s) => a + s.len, 0);

/** Bytes of each category in the stream range [from, from + len). */
function slice(stream: Span[], from: number, len: number): Partial<Record<Cat, number>> {
  const out: Partial<Record<Cat, number>> = {};
  let pos = 0;
  for (const s of stream) {
    const a = Math.max(pos, from), b = Math.min(pos + s.len, from + len);
    if (b > a) out[s.cat] = (out[s.cat] ?? 0) + (b - a);
    pos += s.len;
  }
  return out;
}

/* ---------------- packets and frames ---------------- */

export type Fate = "delivered" | "dropped" | "held" | "resent";

export interface Packet {
  /** 1-based, in send order. */
  n: number;
  /** Byte offset of this packet's data in the stream it carries. */
  offset: number;
  /** Data bytes after the transport header (TCP) or after the IP header (UDP fragments). */
  data: number;
  /** Bytes per category in the whole Ethernet frame (padding counted as l2). */
  bytes: Record<Cat, number>;
  /** IP packet size: what the MTU limits. */
  ipSize: number;
  /** Ethernet frame size, header and FCS included, padded to 64. */
  frame: number;
  fate: Fate;
  /** For UDP: this is fragment k of m (1-based). */
  fragment?: { k: number; of: number };
}

function frameOf(ipSize: number) {
  const raw = ETH_HEADER + ipSize + ETH_FCS;
  return Math.max(ETH_MIN_FRAME, raw);
}

function mkPacket(n: number, offset: number, data: number, parts: Partial<Record<Cat, number>>, ipSize: number, fate: Fate): Packet {
  const frame = frameOf(ipSize);
  const bytes: Record<Cat, number> = { body: 0, http: 0, tls: 0, l4: 0, l3: 0, l2: 0 };
  for (const k of CATS) bytes[k] = parts[k] ?? 0;
  bytes.l2 += frame - ipSize;
  return { n, offset, data, bytes, ipSize, frame, fate };
}

/** The MSS each end advertises in its SYN: its own link MTU minus the IP and TCP headers. */
export const advertisedMss = (c: Config) => LINK_MTU[c.path] - IP_HEADER[c.ip] - TCP_HEADER;
/** The MSS the tunnel router writes into SYNs when clamping. */
export const clampedMss = (ip: Ip) => TUNNEL_MTU - IP_HEADER[ip] - TCP_HEADER;
/** The MSS the connection uses: the smaller of the two SYNs, after any clamping. */
export function negotiatedMss(c: Config): number {
  const adv = advertisedMss(c);
  return c.path === "tunnel" && c.clamp ? Math.min(adv, clampedMss(c.ip)) : adv;
}
/** Payload per data segment: the MSS minus the 12 bytes of timestamps on every segment. */
export const segPayload = (mss: number) => mss - TCP_TIMESTAMPS;

export type Outcome = "delivered" | "late" | "hung";
export type Icmp = "none" | "delivered" | "blocked";

export interface Run {
  n: number;
  cfg: Config;
  /** Bytes the application hands down: HTTP head + body (TCP) or the body (UDP). */
  appBytes: number;
  httpHeadBytes: number;
  tlsRecords: number;
  /** Bytes TCP carries (TLS records) or the UDP datagram size. */
  streamBytes: number;
  mss: number | null;
  payloadPerPacket: number;
  linkMtu: number;
  pathMtu: number;
  /** Every packet the sender put on its link, in order (retransmissions excluded). */
  packets: Packet[];
  /** Frames that carry the request once: what the receiver ends up with (or, in a black hole, the first try). */
  frames: number;
  /** Every frame the sender put on its link, first sends of dropped packets included. */
  sent: number;
  /** Total frame bytes of one copy of every packet. */
  frameBytes: number;
  /** frameBytes + preamble and gap per frame. */
  wireBytes: number;
  /** body / frameBytes. */
  bodyShare: number;
  byCat: Record<Cat, number>;
  outcome: Outcome;
  icmp: Icmp;
  /** Packets too big for the tunnel. */
  tooBig: number;
  /** In a black hole: how many times the first too-big segment was sent before the client gave up. */
  sendsOfFirstDropped: number;
  /** When the client gave up, or extra round trips caused by the ICMP round. */
  extraRtts: number;
}

function simulateUdp(c: Config, n: number): Run {
  const ipH = IP_HEADER[c.ip];
  const mtu = LINK_MTU[c.path];
  const stream = streamFor(c);
  const dgram = total(stream);
  const packets: Packet[] = [];
  if (ipH + dgram <= mtu) {
    packets.push(mkPacket(1, 0, dgram, { ...slice(stream, 0, dgram), l3: ipH }, ipH + dgram, "delivered"));
  } else {
    // The sender fragments: every fragment but the last carries a multiple of 8 data bytes.
    const extra = c.ip === "v6" ? IPV6_FRAG_HEADER : 0;
    const per = Math.floor((mtu - ipH - extra) / 8) * 8;
    const of = Math.ceil(dgram / per);
    for (let k = 0, off = 0; off < dgram; k++, off += per) {
      const len = Math.min(per, dgram - off);
      const p = mkPacket(k + 1, off, len, { ...slice(stream, off, len), l3: ipH + extra }, ipH + extra + len, "delivered");
      p.fragment = { k: k + 1, of };
      packets.push(p);
    }
  }
  return finish(c, n, stream, packets, null, Math.max(...packets.map((p) => p.data)), "delivered", "none", 0, 0, 0);
}

function simulateTcp(c: Config, n: number): Run {
  const ipH = IP_HEADER[c.ip];
  const hdr = TCP_HEADER + TCP_TIMESTAMPS;
  const stream = streamFor(c);
  const len = total(stream);
  const mss = negotiatedMss(c);
  const per = segPayload(mss);
  const limit = pathMtu(c.path);
  const packets: Packet[] = [];
  for (let off = 0, i = 1; off < len; off += per, i++) {
    const d = Math.min(per, len - off);
    packets.push(mkPacket(i, off, d, { ...slice(stream, off, d), l4: hdr, l3: ipH }, ipH + hdr + d, "delivered"));
  }
  const big = packets.filter((p) => p.ipSize > limit);
  if (big.length === 0) return finish(c, n, stream, packets, mss, per, "delivered", "none", 0, 0, 0);

  if (!c.icmpBlocked) {
    // The tunnel router drops each too-big packet and answers with its MTU. The sender lowers
    // its path MTU and resends the dropped bytes in smaller segments: about one extra round trip.
    const newPer = limit - ipH - hdr;
    const out: Packet[] = [];
    for (const p of packets) out.push({ ...p, fate: p.ipSize > limit ? "dropped" : "delivered" });
    let k = out.length + 1;
    for (const p of big) {
      for (let off = p.offset; off < p.offset + p.data; off += newPer) {
        const d = Math.min(newPer, p.offset + p.data - off);
        out.push(mkPacket(k++, off, d, { ...slice(stream, off, d), l4: hdr, l3: ipH }, ipH + hdr + d, "resent"));
      }
    }
    return finish(c, n, stream, out, mss, per, "late", "delivered", big.length, 0, 1);
  }

  // Black hole: every too-big packet is dropped, the ICMP reply never arrives, and the sender
  // keeps resending the same size, doubling its timer, until the client gives up. Packets after
  // the hole arrive but the receiver holds them: TCP delivers bytes only in order.
  const firstBig = big[0].n;
  const out = packets.map((p) => ({ ...p, fate: (p.ipSize > limit ? "dropped" : p.n > firstBig ? "held" : "delivered") as Fate }));
  let sends = 1, t = 0, rto = RTO_MIN_MS;
  while (t + rto <= CLIENT_TIMEOUT_MS) { t += rto; rto *= 2; sends++; }
  return finish(c, n, stream, out, mss, per, "hung", "blocked", big.length, sends, 0);
}

function finish(c: Config, n: number, stream: Span[], packets: Packet[], mss: number | null, per: number,
  outcome: Outcome, icmp: Icmp, tooBig: number, sends: number, extraRtts: number): Run {
  const counted = packets.filter((p) => p.fate !== "dropped" || outcome === "hung");
  const firstCopy = outcome === "late" ? packets.filter((p) => p.fate !== "dropped") : counted;
  const byCat: Record<Cat, number> = { body: 0, http: 0, tls: 0, l4: 0, l3: 0, l2: 0 };
  for (const p of firstCopy) for (const k of CATS) byCat[k] += p.bytes[k];
  const frameBytes = firstCopy.reduce((a, p) => a + p.frame, 0);
  const head = c.transport === "tcp" ? httpHead(c.body).length : 0;
  return {
    n, cfg: c,
    appBytes: head + c.body,
    httpHeadBytes: head,
    tlsRecords: stream.filter((s) => s.cat === "tls").length / 2,
    streamBytes: total(stream),
    mss, payloadPerPacket: per,
    linkMtu: LINK_MTU[c.path], pathMtu: pathMtu(c.path),
    packets,
    frames: firstCopy.length,
    sent: packets.length,
    frameBytes,
    wireBytes: frameBytes + firstCopy.length * ETH_WIRE_EXTRA,
    bodyShare: c.body / frameBytes,
    byCat, outcome, icmp, tooBig,
    sendsOfFirstDropped: sends,
    extraRtts,
  };
}

/** Send one webhook with this configuration. */
export function simulate(c: Config, n = 1): Run {
  return c.transport === "udp" ? simulateUdp(c, n) : simulateTcp(c, n);
}

/* ---------------- the playground state ---------------- */

/** How far the layer view has wrapped the message: 0 = application only ... 4 = Ethernet frames. */
export type Level = 0 | 1 | 2 | 3 | 4;

export interface State {
  cfg: Config;
  runs: Run[];
  level: Level;
}

export type Action =
  | { type: "body"; body: Body }
  | { type: "scheme"; scheme: Scheme }
  | { type: "transport"; transport: Transport }
  | { type: "ip"; ip: Ip }
  | { type: "path"; path: PathKind }
  | { type: "icmp" }
  | { type: "clamp" }
  | { type: "send" }
  | { type: "wrap" }
  | { type: "unwrap" }
  | { type: "reset" };

export const initialConfig = (): Config => ({
  body: 12000, scheme: "https", transport: "tcp", ip: "v4", path: "lan", icmpBlocked: true, clamp: false,
});

export const init = (): State => ({ cfg: initialConfig(), runs: [], level: 4 });

export function step(s: State, a: Action): State {
  const set = (p: Partial<Config>): State => ({ ...s, cfg: { ...s.cfg, ...p } });
  switch (a.type) {
    case "body": return set({ body: a.body });
    case "scheme": return set({ scheme: a.scheme });
    // The tunnel scenario is about TCP; UDP over it depends on per-socket DF settings.
    case "transport": return set(a.transport === "udp" && s.cfg.path === "tunnel" ? { transport: "udp", path: "lan" } : { transport: a.transport });
    case "ip": return set({ ip: a.ip });
    case "path": return set(a.path === "tunnel" ? { path: a.path, transport: "tcp" } : { path: a.path });
    case "icmp": return set({ icmpBlocked: !s.cfg.icmpBlocked });
    case "clamp": return set({ clamp: !s.cfg.clamp });
    case "send": return { ...s, level: 0, runs: [...s.runs, simulate(s.cfg, s.runs.length + 1)].slice(-12) };
    case "wrap": return { ...s, level: Math.min(4, s.level + 1) as Level };
    case "unwrap": return { ...s, level: Math.max(0, s.level - 1) as Level };
    case "reset": return init();
  }
}

/* ---------------- challenges ---------------- */

export interface Goals { split: boolean; efficient: boolean; hole: boolean; fixed: boolean }

export function goals(runs: Run[]): Goals {
  const holeRuns = runs.filter((r) => r.cfg.path === "tunnel" && r.cfg.icmpBlocked && !r.cfg.clamp);
  return {
    split: runs.some((r) => r.frames > 5),
    efficient: runs.some((r) => r.bodyShare > 0.95 && r.outcome !== "hung"),
    hole: holeRuns.some((r) => r.outcome === "hung") && holeRuns.some((r) => r.outcome === "delivered"),
    fixed: runs.some((r) => r.cfg.path === "tunnel" && r.cfg.icmpBlocked && r.cfg.clamp && r.outcome === "delivered" && r.tooBig === 0 && r.frames > 1),
  };
}
