// Purpose: after this, the reader can answer: "Which question did this benchmark really answer, and what do users get?"
// Insight: a benchmark answers the question you coded. Unused results are removed, repeated keys stay warm, and a
// load generator that waits for slow replies skips the requests that would have been slow. All three flatter the system.
//
// Three small models, one per benchmark: a compiler that drops unused work, an LRU cache fed with keys, and a
// server that freezes while requests are due.

/* ---------- price rules: unused results are removed ---------- */
export const RULE_NS = 4;      // one discount rule
export const LOOP_NS = 0.3;    // an empty loop iteration
export const RULES = [120, 1200] as const;
export type Rules = (typeof RULES)[number];
export const priceNs = (rules: number, used: boolean) => (used ? rules * RULE_NS : 0) + LOOP_NS;

/* ---------- product lookup: the keys decide the hit ratio ---------- */
export const PRODUCTS = 40000;
export const CACHE = 2000;
export const HIT_MS = 0.2;
export const MISS_MS = 8;
export const LOOKUPS = 24000;
export const KEYS = ["1", "1000", "10000", "log"] as const;
export type Keys = (typeof KEYS)[number];

/** Repeatable random numbers. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Real traffic: a few popular products and a long tail (weight 1/rank). */
function popular(n: number) {
  const sum: number[] = [];
  let total = 0;
  for (let i = 1; i <= n; i++) { total += 1 / i; sum.push(total); }
  return (u: number) => {
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sum[mid] < u * total) lo = mid + 1; else hi = mid; }
    return lo;
  };
}

export interface Lookup { hits: number; mean: number }
const memo = new Map<Keys, Lookup>();

/** Run lookups through an LRU cache; the first third only warms it up. */
export function lookup(keys: Keys): Lookup {
  const seen = memo.get(keys);
  if (seen) return seen;
  const next = rng(7), pick = popular(PRODUCTS);
  // LRU: `last` holds when each cached key was last used; `order` lists every use, oldest first.
  const last = new Map<number, number>(), order: number[] = [];
  let hits = 0, counted = 0, oldest = 0;
  for (let i = 0; i < LOOKUPS; i++) {
    const key = keys === "log" ? pick(next()) : i % Number(keys);
    const hit = last.has(key);
    last.set(key, i);
    order.push(key);
    while (last.size > CACHE) {
      if (last.get(order[oldest]) === oldest) last.delete(order[oldest]); // not used since: evict
      oldest++;
    }
    if (i >= LOOKUPS / 3) { counted++; if (hit) hits++; }
  }
  const ratio = hits / counted;
  const out = { hits: ratio, mean: ratio * HIT_MS + (1 - ratio) * MISS_MS };
  memo.set(keys, out);
  return out;
}

/* ---------- load test: who sends during the freeze? ---------- */
export const TEST_MS = 20000;
export const GAP_MS = 10;        // 100 requests a second
export const FAST_MS = 5;
export const FREEZE_AT = 8000;
export const FREEZES = [0, 1000, 2000, 4000] as const;
export type Freeze = (typeof FREEZES)[number];
export type Send = "reply" | "schedule";
export interface Sample { due: number; ms: number }
export const PLANNED = TEST_MS / GAP_MS;

/** When a request sent at `sent` is answered. A request inside the freeze waits for its end. */
const finish = (sent: number, freeze: number) =>
  (freeze > 0 && sent < FREEZE_AT + freeze && sent + FAST_MS > FREEZE_AT ? FREEZE_AT + freeze : sent) + FAST_MS;

export function loadTest(send: Send, freeze: Freeze): Sample[] {
  const out: Sample[] = [];
  let free = 0; // when the one waiting client can send again
  for (let due = 0; due < TEST_MS; due += GAP_MS) {
    if (send === "reply") {
      if (due < free) continue; // still waiting: this request is never sent, and nothing records it
      free = finish(due, freeze);
    }
    out.push({ due, ms: finish(due, freeze) - due });
  }
  return out;
}
export function percentile(samples: Sample[], p: number): number {
  const s = samples.map((x) => x.ms).sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
}

/* ---------- the reader's session ---------- */
export type Bench = "price" | "lookup" | "load";
export const BENCHES: Bench[] = ["load", "lookup", "price"];
export type Guess = "5" | "200" | "1800";
export const ANSWER: Guess = "5";
export interface State {
  bench: Bench; guess: Guess | null; ran: boolean;
  used: boolean; rules: Rules; keys: Keys; send: Send; freeze: Freeze;
}
export type Action =
  | { type: "bench"; value: Bench } | { type: "guess"; value: Guess } | { type: "run" }
  | { type: "used"; value: boolean } | { type: "rules"; value: Rules } | { type: "keys"; value: Keys }
  | { type: "send"; value: Send } | { type: "freeze"; value: Freeze } | { type: "reset" };

export const init = (): State => ({ bench: "load", guess: null, ran: false, used: false, rules: 120, keys: "1", send: "reply", freeze: 2000 });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "bench": return { ...s, bench: a.value };
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true };
    case "used": return { ...s, used: a.value };
    case "rules": return { ...s, rules: a.value };
    case "keys": return { ...s, keys: a.value };
    case "send": return { ...s, send: a.value };
    case "freeze": return { ...s, freeze: a.value };
    case "reset": return init();
  }
}

/** What each benchmark reports next to what production does, in milliseconds. */
export function report(s: State, b: Bench): { said: number; real: number } {
  if (b === "price") return { said: priceNs(s.rules, s.used) / 1e6, real: priceNs(s.rules, true) / 1e6 };
  if (b === "lookup") return { said: lookup(s.keys).mean, real: lookup("log").mean };
  return { said: percentile(loadTest(s.send, s.freeze), 0.99), real: percentile(loadTest("schedule", s.freeze), 0.99) };
}
export const honest = (s: State, b: Bench) => {
  const r = report(s, b);
  return Math.abs(r.said - r.real) <= 0.05 * r.real;
};
