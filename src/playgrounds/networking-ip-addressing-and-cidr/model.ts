// Purpose: after this, the reader can answer "which addresses does this host treat as neighbours,
// why did my packet arrive and the answer not, and will these two networks peer?"
// Insight: the prefix length alone draws the border. Each host draws its own, so two hosts can
// disagree, and two networks whose borders cross can never be joined by plain routing.

/** Two hosts and a router share one link. One more host sits on another link behind the router. */
export const A_IP = "10.20.4.10";
export const B_IP = "10.20.5.20";
export const FAR_IP = "10.20.9.30";
export const GATEWAY = "10.20.4.1";
export const ON_LINK = [A_IP, B_IP, GATEWAY];
export const MIN_BITS = 16;
export const MAX_BITS = 28;

export const PAYMENTS = { ip: "10.20.0.0", bits: 16 };
export const STARTS = ["10.20.64.0", "10.21.0.0", "10.24.0.0"] as const;
export type Start = (typeof STARTS)[number];
export const PEER_MIN = 12;
export const PEER_MAX = 24;
/** The part of the address space shown by the peering ruler. */
export const RULER = { ip: "10.16.0.0", bits: 12 };

export const toInt = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
export const toIp = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
export const size = (bits: number) => 2 ** (32 - bits);
export const bitsOf = (ip: string) => toInt(ip).toString(2).padStart(32, "0");

export function range(ip: string, bits: number): { first: number; last: number } {
  const first = Math.floor(toInt(ip) / size(bits)) * size(bits);
  return { first, last: first + size(bits) - 1 };
}
export const contains = (ip: string, bits: number, other: string) => {
  const r = range(ip, bits), n = toInt(other);
  return n >= r.first && n <= r.last;
};

export type Hop = "direct" | "router" | "none";
/** What a host does with a packet: neighbour, router, or no way out because the router is not a neighbour. */
export const nextHop = (self: string, bits: number, to: string): Hop =>
  contains(self, bits, to) ? "direct" : contains(self, bits, GATEWAY) ? "router" : "none";

export interface Leg { from: string; to: string; bits: number; hop: Hop; ok: boolean; why: string }

export function leg(from: string, bits: number, to: string): Leg {
  const hop = nextHop(from, bits, to);
  const base = { from, to, bits, hop };
  if (hop === "none") return { ...base, ok: false, why: `${to} is outside its /${bits}, and so is the router. The packet never leaves.` };
  if (hop === "router") return { ...base, ok: true, why: `${to} is outside its /${bits}, so the router carries it.` };
  return ON_LINK.includes(to)
    ? { ...base, ok: true, why: `${to} is inside its /${bits}, so it goes straight across the link.` }
    : { ...base, ok: false, why: `${to} is inside its /${bits}, so it asks the link for that address. The host is behind the router, and nobody answers.` };
}

export type Target = "B" | "far";
export type Outcome = "answered" | "lost-out" | "lost-back";

/** The far host has a correct /24 on its own link, so its answers always go through its router. */
export function ping(aBits: number, bBits: number, target: Target): { out: Leg; back: Leg | null; outcome: Outcome } {
  const to = target === "B" ? B_IP : FAR_IP;
  const out = leg(A_IP, aBits, to);
  if (!out.ok) return { out, back: null, outcome: "lost-out" };
  const back: Leg = target === "B" ? leg(B_IP, bBits, A_IP)
    : { from: FAR_IP, to: A_IP, bits: 24, hop: "router", ok: true, why: `${A_IP} is outside its /24, so its router carries it back.` };
  return { out, back, outcome: back.ok ? "answered" : "lost-back" };
}

/** Addresses that both networks claim. */
export function shared(start: Start, bits: number): number {
  const p = range(PAYMENTS.ip, PAYMENTS.bits), o = range(start, bits);
  return Math.max(0, Math.min(p.last, o.last) - Math.max(p.first, o.first) + 1);
}

export type Prediction = "works" | "half" | "nothing";
export interface State {
  aBits: number;
  bBits: number;
  target: Target;
  sent: boolean;
  start: Start;
  peerBits: number;
  prediction: Prediction | null;
  revealed: boolean;
}

export type Action =
  | { type: "a"; bits: number }
  | { type: "b"; bits: number }
  | { type: "target"; target: Target }
  | { type: "ping" }
  | { type: "start"; start: Start }
  | { type: "peerBits"; bits: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  aBits: 23, bBits: 24, target: "B", sent: false,
  start: "10.20.64.0", peerBits: 20, prediction: null, revealed: false,
});

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "a": return { ...s, aBits: clamp(a.bits, MIN_BITS, MAX_BITS), sent: false };
    case "b": return { ...s, bBits: clamp(a.bits, MIN_BITS, MAX_BITS), sent: false };
    case "target": return { ...s, target: a.target, sent: false };
    case "ping": {
      const { outcome } = ping(s.aBits, s.bBits, s.target);
      return { ...s, sent: true, revealed: s.revealed || outcome === "lost-back" };
    }
    case "start": return { ...s, start: a.start };
    case "peerBits": return { ...s, peerBits: clamp(a.bits, PEER_MIN, PEER_MAX) };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
