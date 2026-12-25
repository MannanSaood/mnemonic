// Purpose: after this, the reader can answer "ping works and the connection opens, so why does
// the large reply never arrive, how do I find the size that fits, and which fix do I pick?"
// Insight: a narrow link drops only big packets, and the message about it is blocked. Small tests
// pass. Pings that must not be split find the limit by size.
//
// Sizes are whole IPv4 packets. TCP carries 52 bytes of headers per packet (20 IP, 20 TCP, 12
// timestamps), ping 28 (20 IP, 8 ICMP). TCP starts with 10 packets per round trip and doubles.

export const RTT = 40; // ms
export const RTO = RTT + 200; // Linux never waits less than 200 ms on top of the round trip
export const PATIENCE = 30_000; // the client gives up after this
export const LINK = 1500;
export const TCP_HEADERS = 52;
export const PING_HEADERS = 28;
export const PLAIN_PING = 84; // ping's default: 56 bytes of data
export const PROBE_MSS = 1024; // Linux tcp_base_mss, the announced size before options
export const SMALL = 900;
export const LARGE = 48_000;
export const COMMON = [1492, 1450, 1420, 1280] as const;

export const SITES = { office: 1420, depot: 1450, shop: 1492 } as const;
export type Site = keyof typeof SITES;
export type Fix = "none" | "icmp" | "clamp" | "probe";
export type Prediction = "slow" | "part" | "nothing";

export interface Ping { size: number; result: "reply" | "silence" | "told" }
export interface Transfer { bytes: number; got: number; ms: number; packet: number; dropped: number; resent: number; fix: Fix; note: string }
export interface State {
  site: Site;
  fix: Fix;
  size: number;
  pings: Ping[];
  /** Largest size that was answered, smallest that was not. */
  low: number;
  high: number;
  transfer: Transfer | null;
  /** Fixes that delivered the large report on this site. */
  worked: Fix[];
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "ping"; size: number }
  | { type: "size"; value: number }
  | { type: "report"; bytes: number }
  | { type: "fix"; value: Fix }
  | { type: "site"; value: Site }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const on = (site: Site): State => ({ site, fix: "none", size: 1500, pings: [], low: 0, high: LINK + 1, transfer: null, worked: [], prediction: null, revealed: false });
export const init = (): State => on("office");

export const halfway = (s: State) => Math.floor((Math.max(s.low, PLAIN_PING) + s.high) / 2);
export const found = (s: State) => s.high - s.low === 1;

/** Milliseconds to deliver n packets when the first round trip carries `window` and each next one doubles. */
export function rounds(n: number, window: number): number {
  let r = 0;
  for (let w = window; n > 0; w *= 2) { n -= w; r++; }
  return r * RTT;
}

export function transfer(limit: number, fix: Fix, bytes: number): Transfer {
  const full = LINK - TCP_HEADERS;
  const count = (mss: number) => Math.ceil(bytes / mss);
  const base = { bytes, fix, dropped: 0, resent: 0 };
  if (fix === "clamp") {
    const mss = limit - TCP_HEADERS;
    return { ...base, got: bytes, ms: rounds(count(mss), 10), packet: Math.min(limit, bytes + TCP_HEADERS), note: `The gateway changed the segment size in the handshake, so no packet was bigger than ${limit} bytes.` };
  }
  const biggest = Math.min(LINK, bytes + TCP_HEADERS);
  if (biggest <= limit) return { ...base, got: bytes, ms: rounds(count(full), 10), packet: biggest, note: `One packet of ${biggest} bytes. It fits every link, so nothing goes wrong.` };
  const lost = Math.min(10, Math.floor(bytes / full));
  if (fix === "icmp") {
    const mss = limit - TCP_HEADERS;
    return { ...base, got: bytes, ms: RTT + rounds(count(mss), 10), packet: limit, dropped: lost, resent: lost, note: `The first ${lost} packets were dropped. The gateway's message told the API the limit, and it sent them again at ${limit} bytes.` };
  }
  // The retransmission timer doubles. Each time the first packet goes out again at the same size.
  let resent = 0, at = RTO, wait = RTO;
  if (fix === "probe") {
    // Linux: resending has gone on for 3 s when a timer fires, then the segment size drops.
    const first = at;
    while (at - first < 3000) { resent++; wait *= 2; at += wait; }
    const mss = PROBE_MSS - 12;
    return { ...base, got: bytes, ms: at + rounds(count(mss), 1), packet: PROBE_MSS + 40, dropped: lost + resent, resent: resent + 1, note: `After ${(at / 1000).toFixed(1)} s without an answer the API guessed that size is the problem and went on with packets of ${PROBE_MSS + 40} bytes.` };
  }
  while (at < PATIENCE) { resent++; wait *= 2; at += wait; }
  return { ...base, got: 0, ms: PATIENCE, packet: LINK, dropped: lost + resent, resent, note: `Every packet of ${LINK} bytes was dropped at the gateway. The API sent the first one again ${resent} times, always at the same size.` };
}

export function step(s: State, a: Action): State {
  const limit = SITES[s.site];
  switch (a.type) {
    case "ping": {
      const size = Math.max(PLAIN_PING, Math.min(LINK, Math.round(a.size)));
      const fits = size <= limit;
      const result = fits ? "reply" : s.fix === "icmp" ? "told" : "silence";
      return {
        ...s, size, pings: [...s.pings, { size, result }],
        low: result === "told" ? limit : fits ? Math.max(s.low, size) : s.low,
        high: result === "told" ? limit + 1 : fits ? s.high : Math.min(s.high, size),
      };
    }
    case "size": return { ...s, size: a.value };
    case "report": {
      const t = transfer(limit, s.fix, a.bytes);
      const good = a.bytes === LARGE && t.got === t.bytes;
      return { ...s, transfer: t, worked: good && !s.worked.includes(s.fix) ? [...s.worked, s.fix] : s.worked, revealed: s.revealed || t.got === 0 };
    }
    case "fix": return { ...s, fix: a.value, transfer: null };
    case "site": return { ...on(a.value), prediction: s.prediction, revealed: s.revealed };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
