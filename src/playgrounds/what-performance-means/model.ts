// Thumbnail API tuning: four knobs, five metrics, one stakeholder target.
//
// After this, the reader can answer: "Is this endpoint fast?" only once a workload and a target
// are named, and "which metric did that change buy, and which did it pay with?"
// Core insight: latency, throughput, utilisation and cost are different questions. Response time
// is wait + service time. Batching raises capacity and lowers cost per request, but every
// request now waits for its batch to fill and for a longer batch to run, so p99 can rise.
// A cache cuts p50 to the hit time yet barely moves p99, which belongs to the misses. A
// concurrency (queue) limit keeps latency bounded under overload by rejecting requests.
//
// The model is a deterministic queueing approximation, not a simulation of individual requests:
// - Requests arrive at random (Poisson) at `rate` per second. With the cache on, a share
//   HIT_RATIO is answered from the cache in HIT_MS and never reaches a worker.
// - Misses are grouped into batches of `batch` images. A request waits for its batch to fill,
//   uniformly between 0 and (batch − 1) / miss rate.
// - A batch takes FIXED_MS + batch × PER_IMAGE_MS on one GPU worker. Batches queue for
//   `workers` identical workers. The wait for a worker uses the M/M/c (Erlang C) result,
//   scaled by the Allen-Cunneen factor (ca² + cs²) / 2 for batch arrivals (ca² = 1 / batch) and
//   moderately variable service (cs² = CS2). With the limit on, the queue holds at most
//   LIMIT_PER_WORKER batches per worker (M/M/c/K) and the rest are rejected with a 503.
// - Percentiles come from the exact distribution of fill + wait + service under these
//   assumptions, found numerically. Pure functions; the same settings always give the same numbers.

export const FIXED_MS = 30;      // per call: one object-storage round trip plus a kernel launch
export const PER_IMAGE_MS = 8;   // per image in the batch
export const HIT_MS = 3;         // a thumbnail served from the cache
export const HIT_RATIO = 0.6;    // share of requests for thumbnails already in the cache
export const CS2 = 0.5;          // squared coefficient of variation of batch service time
export const LIMIT_PER_WORKER = 2;
export const WORKER_PER_HOUR = 0.8; // one GPU worker, USD
export const CACHE_PER_HOUR = 0.4;  // one cache node, USD
export const BATCHES = [1, 2, 4, 8, 16] as const;
export const MIN_WORKERS = 1, MAX_WORKERS = 12;
export const MIN_RATE = 20, MAX_RATE = 400, RATE_STEP = 10;
export const TARGET = { rate: 200, p99: 300, maxRejected: 0.001 } as const;

export interface Config {
  /** Requests per second offered to the API. */
  rate: number;
  workers: number;
  batch: number;
  cache: boolean;
  /** Bound the queue at LIMIT_PER_WORKER batches per worker and reject the rest. */
  limit: boolean;
}

export interface Result {
  config: Config;
  /** Service time of one batch, ms. */
  batchMs: number;
  /** GPU ms of work per image: the efficiency number. */
  workPerImage: number;
  /** Offered load on the workers: arrival rate of batches × batch time / workers. */
  rho: number;
  /** Measured-style utilisation: share of worker time busy, at most 1. */
  util: number;
  /** Most requests per second the setup can serve (misses limited by the workers). */
  capacity: number;
  /** Requests per second actually answered with a thumbnail. */
  served: number;
  /** Share of requests rejected (limit on) or never answered in time (overload, limit off). */
  rejected: number;
  /** The queue grows without bound: no steady state, latency keeps climbing. */
  unbounded: boolean;
  p50: number | null;
  p99: number | null;
  /** Mean components of a miss, ms: waiting for the batch to fill, for a worker, and the work. */
  parts: { fill: number; queue: number; service: number };
  /** Dollars per hour, and per million requests served. */
  perHour: number;
  perMillion: number | null;
}

/* ---------------- queueing pieces ---------------- */

/** Erlang C: probability an arriving job waits, for c servers and offered load a (in servers). */
export function erlangC(c: number, a: number): number {
  if (a >= c) return 1;
  let term = 1, sum = 1; // a^k / k! for k = 0
  for (let k = 1; k < c; k++) { term *= a / k; sum += term; }
  const top = term * (a / c) * (c / (c - a)); // a^c / c! × c / (c − a)
  return top / (sum + top);
}

/** P(Erlang(k, 1) > y) = e^−y Σ_{i<k} y^i / i!. */
function erlangSurv(k: number, y: number): number {
  let term = 1, sum = 1;
  for (let i = 1; i < k; i++) { term *= y / i; sum += term; }
  return Math.exp(-y) * sum;
}

interface WaitModel {
  /** P(wait for a worker > x ms) for an accepted batch. */
  surv: (x: number) => number;
  mean: number;
  blocked: number;
}

function waitModel(c: number, lambdaB: number, serviceMs: number, factor: number, limit: boolean): WaitModel | null {
  const mu = 1 / serviceMs;
  const a = lambdaB / mu, rho = a / c;
  if (!limit) {
    if (rho >= 1) return null;
    const C = erlangC(c, a);
    const theta = (c * mu - lambdaB) / factor; // decay rate of the conditional wait
    return { surv: (x) => (x < 0 ? 1 : C * Math.exp(-theta * x)), mean: C / theta, blocked: 0 };
  }
  // M/M/c/K with K = c + LIMIT_PER_WORKER × c places in the system.
  const K = c + LIMIT_PER_WORKER * c;
  const p: number[] = [1];
  for (let n = 1; n <= K; n++) p.push(n <= c ? p[n - 1] * a / n : p[n - 1] * rho);
  const total = p.reduce((x, y) => x + y, 0);
  const blocked = p[K] / total;
  const accepted = total - p[K];
  const q = p.slice(0, K).map((x) => x / accepted); // what an accepted arrival finds (PASTA)
  const beta = (c * mu) / factor;
  let mean = 0;
  for (let n = c; n < K; n++) mean += q[n] * (n - c + 1) / beta;
  return {
    surv: (x) => {
      if (x < 0) return 1;
      let s = 0;
      for (let n = c; n < K; n++) s += q[n] * erlangSurv(n - c + 1, beta * x);
      return s;
    },
    mean,
    blocked,
  };
}

const SLICES = 64;

export function analyse(cfg: Config): Result {
  const h = cfg.cache ? HIT_RATIO : 0;
  const missRate = cfg.rate * (1 - h);          // per second
  const lambdaB = missRate / cfg.batch / 1000;   // batches per ms
  const batchMs = FIXED_MS + cfg.batch * PER_IMAGE_MS;
  const rho = (lambdaB * batchMs) / cfg.workers;
  const missCapacity = (cfg.workers * cfg.batch * 1000) / batchMs;
  const capacity = missCapacity / (1 - h);
  const factor = (1 / cfg.batch + CS2) / 2;
  const fillMax = cfg.batch > 1 ? ((cfg.batch - 1) / missRate) * 1000 : 0; // ms
  const wm = waitModel(cfg.workers, lambdaB, batchMs, factor, cfg.limit);
  const perHour = cfg.workers * WORKER_PER_HOUR + (cfg.cache ? CACHE_PER_HOUR : 0);

  if (!wm) {
    const served = Math.min(cfg.rate, missCapacity + cfg.rate * h);
    return {
      config: { ...cfg }, batchMs, workPerImage: batchMs / cfg.batch, rho, util: 1, capacity, served,
      rejected: 1 - served / cfg.rate, unbounded: true, p50: null, p99: null,
      parts: { fill: fillMax / 2, queue: Infinity, service: batchMs },
      perHour, perMillion: (perHour / (served * 3600)) * 1e6,
    };
  }

  const missSurv = (t: number) => {
    const base = t - batchMs;
    if (fillMax === 0) return wm.surv(base);
    let s = 0;
    for (let i = 0; i < SLICES; i++) s += wm.surv(base - ((i + 0.5) / SLICES) * fillMax);
    return s / SLICES;
  };
  const surv = (t: number) => (1 - h) * missSurv(t) + (t < HIT_MS ? h : 0);
  const quantile = (q: number) => {
    const target = 1 - q;
    let lo = 0, hi = 64;
    while (surv(hi) > target && hi < 1e8) hi *= 2;
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      if (surv(mid) > target) lo = mid; else hi = mid;
    }
    return hi;
  };
  const served = cfg.rate * h + missRate * (1 - wm.blocked);
  const util = Math.min(1, rho * (1 - wm.blocked));
  return {
    config: { ...cfg }, batchMs, workPerImage: batchMs / cfg.batch, rho, util, capacity, served,
    rejected: 1 - served / cfg.rate, unbounded: false,
    p50: quantile(0.5), p99: quantile(0.99),
    parts: { fill: fillMax / 2, queue: wm.mean, service: batchMs },
    perHour, perMillion: (perHour / (served * 3600)) * 1e6,
  };
}

/** Does a result meet the stakeholder's target? */
export const meets = (r: Result) =>
  r.config.rate === TARGET.rate && r.p99 !== null && r.p99 < TARGET.p99 && r.rejected < TARGET.maxRejected;

let cheapestMemo: Result | null = null;
/**
 * The cheapest setting on the whole grid that meets the target (computed once). At the target
 * rate a passing setting serves every request, so its cost per request follows its hourly price:
 * walk the grid from the cheapest hourly price up and stop at the first price with a pass.
 */
export function cheapest(): Result {
  if (cheapestMemo) return cheapestMemo;
  const grid: Config[] = [];
  for (let w = MIN_WORKERS; w <= MAX_WORKERS; w++)
    for (const b of BATCHES)
      for (const cache of [false, true])
        for (const limit of [false, true]) grid.push({ rate: TARGET.rate, workers: w, batch: b, cache, limit });
  const price = (c: Config) => c.workers * WORKER_PER_HOUR + (c.cache ? CACHE_PER_HOUR : 0);
  grid.sort((a, b) => price(a) - price(b));
  let best: Result | null = null;
  for (const c of grid) {
    if (best && price(c) > best.perHour + 1e-9) break;
    const r = analyse(c);
    if (meets(r) && (!best || r.perMillion! < best.perMillion! - 1e-9 || (Math.abs(r.perMillion! - best.perMillion!) < 1e-9 && r.p99! < best.p99!))) best = r;
  }
  cheapestMemo = best!;
  return best!;
}

/* ---------------- the reader's state ---------------- */

export const CHALLENGES = [
  { id: "target", text: `Meet the target: p99 under ${TARGET.p99} ms at ${TARGET.rate} req/s, with under 0.1% rejected.` },
  { id: "cheapest", text: "Meet it for the least cost per million requests." },
  { id: "tradeoff", text: "Make one change that raises capacity and also makes p99 worse." },
  { id: "shed", text: "Traffic doubles to 400 req/s on 2 workers with the cache on. Keep p99 under 300 ms without adding a worker. What did it cost?" },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

export type Guess = "both-better" | "capacity-up-p99-up" | "capacity-down" | "nothing";

export interface State {
  config: Config;
  /** Recent runs, newest first. */
  runs: Result[];
  guess: Guess | null;
  done: ChallengeId[];
}

export type Action =
  | { type: "rate"; value: number }
  | { type: "workers"; value: number }
  | { type: "batch"; value: number }
  | { type: "cache"; on: boolean }
  | { type: "limit"; on: boolean }
  | { type: "guess"; value: Guess }
  | { type: "reset" };

export const START: Config = { rate: 200, workers: 10, batch: 1, cache: false, limit: false };

export function init(): State {
  return { config: { ...START }, runs: [analyse(START)], guess: null, done: [] };
}

const same = (a: Config, b: Config) =>
  a.rate === b.rate && a.workers === b.workers && a.batch === b.batch && a.cache === b.cache && a.limit === b.limit;

function settle(s: State, config: Config): State {
  if (same(config, s.config)) return s;
  const prev = s.runs[0];
  const r = analyse(config);
  const runs = [r, ...s.runs.filter((x) => !same(x.config, config))].slice(0, 12);
  const done = new Set(s.done);
  if (meets(r)) done.add("target");
  if (meets(r) && r.perMillion! <= cheapest().perMillion! * 1.0001) done.add("cheapest");
  if (prev && prev.p99 !== null && r.p99 !== null && r.capacity > prev.capacity * 1.05 && r.p99 > prev.p99 * 1.05) done.add("tradeoff");
  if (r.config.rate >= 400 && r.config.workers <= 2 && r.config.cache && r.p99 !== null && r.p99 < TARGET.p99) done.add("shed");
  return { ...s, config, runs, done: CHALLENGES.map((c) => c.id).filter((id) => done.has(id)) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return s.guess ? s : { ...s, guess: a.value };
    case "rate": {
      const v = Math.round(a.value / RATE_STEP) * RATE_STEP;
      return settle(s, { ...s.config, rate: Math.max(MIN_RATE, Math.min(MAX_RATE, v)) });
    }
    case "workers": return settle(s, { ...s.config, workers: Math.max(MIN_WORKERS, Math.min(MAX_WORKERS, Math.round(a.value))) });
    case "batch": return settle(s, { ...s.config, batch: (BATCHES as readonly number[]).includes(a.value) ? a.value : s.config.batch });
    case "cache": return settle(s, { ...s.config, cache: a.on });
    case "limit": return settle(s, { ...s.config, limit: a.on });
  }
}

export const current = (s: State) => s.runs[0];
export const previous = (s: State) => s.runs[1] ?? null;

/** The prediction is revealed once the reader has batched (4 or more) at the starting rate. */
export const revealed = (s: State) => s.runs.some((r) => r.config.batch >= 4 && r.config.rate === START.rate);

/** One metric compared between two runs: which way it moved and whether that is better. */
export type Metric = "p50" | "p99" | "served" | "capacity" | "util" | "perMillion" | "rejected";
export const LOWER_IS_BETTER: Record<Metric, boolean> = {
  p50: true, p99: true, served: false, capacity: false, util: false, perMillion: true, rejected: true,
};
export function delta(prev: Result | null, cur: Result, m: Metric): "better" | "worse" | "same" {
  if (!prev) return "same";
  const a = prev[m], b = cur[m];
  if (a === null && b === null) return "same";
  if (a === null) return "better";  // was unbounded, now finite
  if (b === null) return "worse";
  const tol = Math.max(Math.abs(a), 1e-9) * 0.02;
  if (m === "rejected" && Math.abs(b - a) < 1e-5) return "same";
  if (Math.abs(b - a) <= tol) return "same";
  return (b < a) === LOWER_IS_BETTER[m] ? "better" : "worse";
}

export const fmtMs = (ms: number | null) =>
  ms === null || !Number.isFinite(ms) ? "∞" : ms >= 10_000 ? `${Math.round(ms / 1000)} s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 10 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`;
export const fmtUsd = (x: number | null) => (x === null ? "–" : `$${x < 10 ? x.toFixed(2) : Math.round(x)}`);
export const pct = (x: number) => (x > 0 && x < 0.001 ? "<0.1%" : x < 0.1 && x > 0 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);
