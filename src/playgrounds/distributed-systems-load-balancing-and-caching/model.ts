// Purpose: after this, the reader can answer: "Eight servers with a cache each still send too much
// to the database. Do I need bigger caches, or another way to spread the requests?"
// Core insight: the balancer decides how much the caches are worth. Sent anywhere, every server
// learns the same popular products and the rest is missed eight times. Sent by product, each one is
// cached once, and a very popular one overloads its server. Send only those few anywhere.
// Second part: what the caches hide comes back at once when they are empty.
//
// A real simulation: 2,000 products with skewed popularity, eight LRU caches, a fixed random seed.
// Plain state + pure functions, tested without a browser.

export type Policy = "any" | "product" | "mixed";
export const POLICIES: Policy[] = ["any", "product", "mixed"];
export const POLICY_LABEL: Record<Policy, string> = { any: "To any server, in turn", product: "By product", mixed: "By product, the top 10 to any" };
export const PRODUCTS = 2000;
export const SERVERS = 8;
export const HOT = 10;
export const RATE = 10_000; // requests a second
export const SLICE = 1000; // requests simulated at a time: a tenth of a second
export const DB_LIMIT = 3000; // requests a second the database can answer
export const SERVER_LIMIT = 2000; // requests a second one server can answer
export const SIZES = [50, 100, 400];

export interface Cluster { caches: Map<number, true>[]; seed: number; turn: number }
export const cluster = (): Cluster => ({ caches: Array.from({ length: SERVERS }, () => new Map()), seed: 7, turn: 0 });

/** Product k is asked for in proportion to 1/k. */
const CUMULATIVE = (() => { let sum = 0; const out = Array.from({ length: PRODUCTS }, (_, i) => (sum += 1 / (i + 1))); return out.map((x) => x / sum); })();
function pick(u: number): number {
  let lo = 0, hi = PRODUCTS - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (CUMULATIVE[mid] < u) lo = mid + 1; else hi = mid; }
  return lo;
}
const random = (seed: number): [number, number] => {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
};
const home = (product: number) => (Math.imul(product + 1, 2654435761) >>> 0) % SERVERS;

export interface Slice { hits: number; db: number; failed: number; load: number[] }
/** A tenth of a second of traffic. Returns the new cluster and what happened. */
export function serve(c: Cluster, policy: Policy, size: number): [Cluster, Slice] {
  const caches = c.caches.map((m) => new Map(m)), load = Array<number>(SERVERS).fill(0), out: Slice = { hits: 0, db: 0, failed: 0, load };
  let { seed, turn } = c;
  for (let i = 0; i < SLICE; i++) {
    const [u, next] = random(seed); seed = next;
    const product = pick(u);
    const s = policy === "any" || (policy === "mixed" && product < HOT) ? turn++ % SERVERS : home(product);
    load[s]++;
    const cache = caches[s];
    if (cache.delete(product)) { cache.set(product, true); out.hits++; continue; }
    out.db++;
    // The database answers what it can. A failed answer is not cached.
    if (out.db > (DB_LIMIT * SLICE) / RATE) { out.failed++; continue; }
    cache.set(product, true);
    while (cache.size > size) cache.delete(cache.keys().next().value!);
  }
  return [{ caches, seed, turn }, out];
}
export interface Report { hitRate: number; db: number; busiest: number; failed: number; distinct: number }
const perSecond = RATE / SLICE;
export function report(c: Cluster, slices: Slice[]): Report {
  const n = slices.length || 1, sum = (f: (s: Slice) => number) => slices.reduce((t, s) => t + f(s), 0) / n;
  return {
    hitRate: sum((s) => s.hits) / SLICE, db: sum((s) => s.db) * perSecond, failed: sum((s) => s.failed) * perSecond,
    busiest: Math.max(...Array.from({ length: SERVERS }, (_, i) => sum((s) => s.load[i]))) * perSecond,
    distinct: new Set(c.caches.flatMap((m) => [...m.keys()])).size,
  };
}
export function play(c: Cluster, policy: Policy, size: number, slices: number): [Cluster, Slice[]] {
  const out: Slice[] = [];
  for (let i = 0; i < slices; i++) { const [next, s] = serve(c, policy, size); c = next; out.push(s); }
  return [c, out];
}
/** Warm caches, then two seconds that count. */
export function settled(policy: Policy, size: number): { cluster: Cluster; slices: Slice[] } {
  const [warm] = play(cluster(), policy, size, 60);
  const [c, slices] = play(warm, policy, size, 20);
  return { cluster: c, slices };
}
export const healthy = (r: Report) => r.failed === 0 && r.busiest <= SERVER_LIMIT;

/* ---------------- state ---------------- */

export interface State { policy: Policy; size: number; cluster: Cluster; slices: Slice[]; event: "settled" | "all" | "one"; seen: string[]; predict: string | null; revealed: boolean }
export type Action = { type: "policy"; policy: Policy } | { type: "size"; size: number } | { type: "empty"; which: "all" | "one" } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "less";
export const init = (): State => ({ policy: "any", size: 100, ...settled("any", 100), event: "settled", seen: ["any:100"], predict: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "policy": case "size": {
      const policy = a.type === "policy" ? a.policy : s.policy, size = a.type === "size" ? a.size : s.size;
      return { ...s, policy, size, ...settled(policy, size), event: "settled", seen: [...new Set([...s.seen, `${policy}:${size}`])], revealed: s.revealed || (policy !== "any" && size === 100) };
    }
    case "empty": {
      const base = settled(s.policy, s.size).cluster;
      const start = { ...base, caches: base.caches.map((m, i) => (a.which === "all" || i === 0 ? new Map<number, true>() : m)) };
      const [c, slices] = play(start, s.policy, s.size, 20);
      return { ...s, cluster: c, slices, event: a.which, seen: [...new Set([...s.seen, `empty:${a.which}:${s.policy}:${s.size}`])] };
    }
  }
}
export const CHALLENGES = [
  { id: "hot", text: "Relieve the database, and overload a server instead." },
  { id: "both", text: "Keep every limit with caches of 100 products." },
  { id: "cliff", text: "Take a system that keeps every limit, and break it by emptying the caches." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) =>
  id === "hot" ? s.seen.some((x) => x.startsWith("product:")) : id === "both" ? s.seen.includes("mixed:100") : s.seen.some((x) => x.startsWith("empty:all:mixed:") && x !== "empty:all:mixed:50");
