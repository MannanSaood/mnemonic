// Purpose: after this, the reader can answer "which route does a router use when several match, why
// did one small route pull my traffic away, and what stops a packet that goes round in circles?"
// Insight: every router makes one local decision, and the longest matching prefix wins whatever the
// order of the table. No router sees the whole path, so two of them can send a packet back and
// forth. Only the TTL ends that.

export type Via = "core" | "cloud" | "internet" | "discard" | "local";
export type RouterId = "edge" | "core" | "cloud";
export interface Prefix { net: number; bits: number }
export interface Route { prefix: string; via: Via }
export type End = "old" | "new" | "outside" | "lost" | "discarded" | "noroute" | "ttl";
export interface Hop { router: RouterId; route: Route | null; ttl: number }
export interface Trip { dst: string; hops: Hop[]; end: End; matched: number; first: Route | null }
export type Prediction = "internet" | "core" | "cloud";

/** The default of Linux for packets that a host sends. */
export const TTL = 64;
export const MAX_ROUTES = 6;
export const PRESETS = [
  { addr: "10.20.7.9", label: "payments db" },
  { addr: "10.20.7.40", label: "reports" },
  { addr: "10.20.3.5", label: "ledger" },
  { addr: "198.51.100.20", label: "partner" },
] as const;

export interface State {
  routes: Route[];
  dst: string;
  attached: boolean;
  newPrefix: string;
  newVia: Exclude<Via, "local">;
  problem: string | null;
  trip: Trip | null;
  sent: number;
  prediction: Prediction | null;
}

export type Action =
  | { type: "send" }
  | { type: "dst"; value: string }
  | { type: "reverse" }
  | { type: "remove"; prefix: string }
  | { type: "newPrefix"; value: string }
  | { type: "newVia"; value: Exclude<Via, "local"> }
  | { type: "add" }
  | { type: "attach"; on: boolean }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  routes: [{ prefix: "0.0.0.0/0", via: "internet" }, { prefix: "10.0.0.0/8", via: "core" }, { prefix: "10.20.7.0/24", via: "cloud" }],
  dst: "10.20.7.9", attached: true, newPrefix: "10.20.7.9/32", newVia: "core",
  problem: null, trip: null, sent: 0, prediction: null,
});

export function parseAddr(text: string): number | null {
  const parts = text.trim().split(".");
  if (parts.length !== 4 || !parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255)) return null;
  return parts.reduce((n, p) => n * 256 + Number(p), 0);
}

export function parsePrefix(text: string): Prefix | null {
  const [addr, len, more] = text.trim().split("/");
  const net = parseAddr(addr);
  if (net === null || more !== undefined || !/^(0|[1-9]\d?)$/.test(len ?? "") || Number(len) > 32) return null;
  return { net, bits: Number(len) };
}

/** The first `bits` bits, as a number. Division keeps this free of 32-bit sign trouble. */
const head = (n: number, bits: number) => Math.floor(n / 2 ** (32 - bits));
export const covers = (p: Prefix, addr: number) => head(p.net, p.bits) === head(addr, p.bits);
export const bitsOf = (r: Route) => parsePrefix(r.prefix)!.bits;
export const matches = (r: Route, addr: number) => covers(parsePrefix(r.prefix)!, addr);

/** The whole decision of a router: of all routes that match, the one with the longest prefix. */
export function lookup(routes: Route[], addr: number): Route | null {
  let best: Route | null = null;
  for (const r of routes) if (matches(r, addr) && (!best || bitsOf(r) > bitsOf(best))) best = r;
  return best;
}

export const CORE: Route[] = [{ prefix: "10.20.0.0/16", via: "local" }];
/** core and cloud send everything they do not know back to the edge. */
export function tableOf(s: State, id: RouterId): Route[] {
  if (id === "edge") return s.routes;
  if (id === "core") return CORE;
  return s.attached ? [{ prefix: "10.20.7.0/24", via: "local" }] : [];
}

const PRIVATE = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].map((p) => parsePrefix(p)!);

export function travel(s: State): Trip | null {
  const addr = parseAddr(s.dst);
  if (addr === null) return null;
  const hops: Hop[] = [];
  const done = (end: End): Trip => ({
    dst: s.dst.trim(), hops, end, matched: s.routes.filter((r) => matches(r, addr)).length, first: s.routes.find((r) => matches(r, addr)) ?? null,
  });
  let at: RouterId = "edge";
  for (let ttl = TTL; ; ttl--) {
    const route = lookup(tableOf(s, at), addr);
    hops.push({ router: at, route, ttl });
    if (at === "edge" && !route) return done("noroute");
    if (route?.via === "discard") return done("discarded");
    if (ttl - 1 === 0) return done("ttl");
    if (route?.via === "local") return done(at === "core" ? "old" : "new");
    if (route?.via === "internet") return done(PRIVATE.some((p) => covers(p, addr)) ? "lost" : "outside");
    at = at === "edge" ? (route!.via as RouterId) : "edge";
  }
}

export const visits = (t: Trip, id: RouterId) => t.hops.filter((h) => h.router === id).length;

export function step(s: State, a: Action): State {
  const edited = { ...s, trip: null, problem: null };
  switch (a.type) {
    case "send": {
      const trip = travel(s);
      return trip ? { ...s, trip, problem: null, sent: s.sent + 1 } : { ...s, problem: "That is not an IPv4 address. Write four numbers from 0 to 255, such as 10.20.7.9." };
    }
    case "dst": return { ...edited, dst: a.value };
    case "reverse": return { ...edited, routes: [...s.routes].reverse() };
    case "remove": return { ...edited, routes: s.routes.filter((r) => r.prefix !== a.prefix) };
    case "newPrefix": return { ...s, newPrefix: a.value, problem: null };
    case "newVia": return { ...s, newVia: a.value };
    case "add": {
      const p = parsePrefix(s.newPrefix);
      if (!p) return { ...s, problem: "Write the route as an address, a slash and a length from 0 to 32, such as 10.20.7.9/32." };
      if (p.net % 2 ** (32 - p.bits) !== 0) return { ...s, problem: `The address has bits set after the first ${p.bits}. Linux refuses such a route too.` };
      const prefix = s.newPrefix.trim(), at = s.routes.findIndex((r) => r.prefix === prefix);
      const route: Route = { prefix, via: s.newVia };
      if (at >= 0) return { ...edited, routes: s.routes.map((r, i) => (i === at ? route : r)) };
      if (s.routes.length >= MAX_ROUTES) return { ...s, problem: "This small table is full. Remove a route first." };
      return { ...edited, routes: [...s.routes, route] };
    }
    case "attach": return { ...edited, attached: a.on };
    case "predict": return s.sent ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
