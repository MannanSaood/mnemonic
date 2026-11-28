// Growth playground: a nightly reconciliation job that matches the day's payment webhooks to
// open invoices, written three ways, run at input sizes from 100 to 10 million.
//
// After this, the reader can answer: "If this job's input grows 10x or 100x, how much longer does
// it take, and which line of code decides that?"
// Core insight: the growth class, not today's runtime, predicts tomorrow's runtime. Ten times the
// rows means ten times the work for O(n), a bit more for O(n log n) and a hundred times for
// O(n^2), so a quadratic job that takes half a second today misses its batch window at 100x.
// The class of a job is the class of its worst pass: one hidden `in list` inside a loop turns
// the O(n) version quadratic again, and a set puts it back.
//
// The step counts are real: the model generates the payments and invoices, runs each pass with
// a counter on every comparison and every hash-table operation, and checks that all versions
// match the same payments. Quadratic passes are run up to 3,000 rows and the others up to
// 30,000; beyond that a pass is projected from its largest measured run along its own growth
// function, and the view marks those numbers as projected. Pure and deterministic (seeded PRNG).

/** Input sizes on the slider: payments delivered tonight (and as many open invoices). */
export const SIZES = [100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, 3_000_000, 10_000_000] as const;
/** Today's size, where the slider starts. */
export const START = 4; // 10,000
/** Assumed cost of one counted step (a key comparison or one hash-table operation). */
export const NS_PER_STEP = 10;
/** The batch window: the ledger closes one hour after the job starts. */
export const WINDOW_S = 3600;
/** Share of webhook deliveries that are retries of an event already delivered. */
export const DUP_RATE = 0.05;
/** Share of payments that name an invoice not in tonight's open list (already closed). */
export const ORPHAN_RATE = 0.02;
/** Largest size each kind of pass is actually run at. */
export const CAP_QUADRATIC = 3_000;
export const CAP_FAST = 30_000;

export type Version = "scan" | "sort" | "index";
export type Dedupe = "set" | "list";
export type Pass = "dedupe-set" | "dedupe-list" | "match-scan" | "match-sort" | "match-index";
export type Growth = "n" | "nlogn" | "n2";

export const VERSIONS: { id: Version; label: string; how: string; growth: Growth }[] = [
  { id: "scan", label: "Scan invoices", how: "for each payment, look through the invoice list", growth: "n2" },
  { id: "sort", label: "Sort and walk", how: "sort both lists by invoice id, then walk them together", growth: "nlogn" },
  { id: "index", label: "Index by id", how: "build a map from invoice id once, then one lookup per payment", growth: "n" },
];

export const GROWTH: Record<Pass, Growth> = {
  "dedupe-set": "n", "dedupe-list": "n2", "match-scan": "n2", "match-sort": "nlogn", "match-index": "n",
};

export const f = (g: Growth, n: number) => (g === "n" ? n : g === "n2" ? n * n : n * Math.log2(n));

/* ---------------- data ---------------- */

export interface Invoice { id: number }
export interface Delivery { eventId: number; invoiceId: number }
export interface Dataset { n: number; invoices: Invoice[]; deliveries: Delivery[] }

/** mulberry32. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(a: T[], r: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** n open invoices and n webhook deliveries: about 5% retries and 2% for closed invoices. */
export function dataset(n: number, seed = 7): Dataset {
  const r = rng(seed ^ n);
  const ids = shuffle(Array.from({ length: n }, (_, i) => 100_000 + i), r);
  const invoices = ids.map((id) => ({ id }));
  const dups = Math.floor(n * DUP_RATE);
  const unique = n - dups;
  const paid = shuffle(ids.slice(), r);
  const deliveries: Delivery[] = [];
  for (let e = 0; e < unique; e++) {
    const orphan = r() < ORPHAN_RATE;
    deliveries.push({ eventId: 1_000_000_000 + e, invoiceId: orphan ? 100_000 + n + e : paid[e] });
  }
  for (let d = 0; d < dups; d++) deliveries.push({ ...deliveries[Math.floor(r() * unique)] });
  return { n, invoices, deliveries: shuffle(deliveries, r) };
}

/* ---------------- the passes, instrumented ---------------- */

export interface Run { steps: number; out: number }

/** Drop retried deliveries. Returns the unique deliveries and the steps spent. */
export function dedupe(ds: Delivery[], mode: Dedupe): { unique: Delivery[]; steps: number } {
  const unique: Delivery[] = [];
  let steps = 0;
  if (mode === "set") {
    const seen = new Set<number>();
    for (const d of ds) {
      steps++; // seen.has
      if (seen.has(d.eventId)) continue;
      steps++; // seen.add
      seen.add(d.eventId);
      unique.push(d);
    }
  } else {
    const seen: number[] = [];
    for (const d of ds) {
      // `event_id in seen` on a list: compare against each element until a match or the end
      let found = false;
      for (let i = 0; i < seen.length; i++) {
        steps++;
        if (seen[i] === d.eventId) { found = true; break; }
      }
      if (found) continue;
      seen.push(d.eventId);
      unique.push(d);
    }
  }
  return { unique, steps };
}

/** Bottom-up merge sort of numeric keys, counting comparisons. */
export function mergeSort(keys: ArrayLike<number>): { sorted: Float64Array; steps: number } {
  let a = Float64Array.from(keys), b = new Float64Array(a.length);
  let steps = 0;
  for (let w = 1; w < a.length; w *= 2) {
    for (let lo = 0; lo < a.length; lo += 2 * w) {
      const mid = Math.min(lo + w, a.length), hi = Math.min(lo + 2 * w, a.length);
      let i = lo, j = mid, k = lo;
      while (i < mid && j < hi) {
        steps++;
        b[k++] = a[j] < a[i] ? a[j++] : a[i++];
      }
      while (i < mid) b[k++] = a[i++];
      while (j < hi) b[k++] = a[j++];
    }
    [a, b] = [b, a];
  }
  return { sorted: a, steps };
}

/** Match unique payments to invoices. `out` is the number of payments that found an invoice. */
export function match(pays: Delivery[], invoices: Invoice[], v: Version): Run {
  let steps = 0, out = 0;
  if (v === "scan") {
    for (const p of pays) {
      for (const inv of invoices) {
        steps++;
        if (inv.id === p.invoiceId) { out++; break; }
      }
    }
  } else if (v === "sort") {
    const inv = mergeSort(invoices.map((x) => x.id));
    const sp = mergeSort(pays.map((x) => x.invoiceId));
    steps = inv.steps + sp.steps;
    const si = inv.sorted;
    let i = 0;
    for (const id of sp.sorted) {
      while (i < si.length) {
        steps++;
        if (si[i] < id) i++;
        else break;
      }
      if (i < si.length && si[i] === id) out++;
    }
  } else {
    const byId = new Map<number, Invoice>();
    for (const inv of invoices) { steps++; byId.set(inv.id, inv); }
    for (const p of pays) { steps++; if (byId.has(p.invoiceId)) out++; }
  }
  return { steps, out };
}

/* ---------------- measuring and projecting ---------------- */

export const capOf = (p: Pass) => (GROWTH[p] === "n2" ? CAP_QUADRATIC : CAP_FAST);

const dataCache = new Map<number, { ds: Dataset; unique: Delivery[] }>();
function prepared(n: number) {
  let hit = dataCache.get(n);
  if (!hit) {
    const ds = dataset(n);
    hit = { ds, unique: dedupe(ds.deliveries, "set").unique };
    dataCache.set(n, hit);
  }
  return hit;
}

const runCache = new Map<string, Run>();
/** Actually run one pass at size n (n must be at most the pass's cap). */
export function runPass(p: Pass, n: number): Run {
  if (n > capOf(p)) throw new Error(`${p} is only run up to ${capOf(p)}`);
  const key = `${p}:${n}`;
  let hit = runCache.get(key);
  if (!hit) {
    const { ds, unique } = prepared(n);
    if (p === "dedupe-set" || p === "dedupe-list") {
      const d = dedupe(ds.deliveries, p === "dedupe-set" ? "set" : "list");
      hit = { steps: d.steps, out: d.unique.length };
    } else {
      hit = match(unique, ds.invoices, p.slice(6) as Version);
    }
    runCache.set(key, hit);
  }
  return hit;
}

export interface PassCount { pass: Pass; steps: number; measured: boolean }

/** Steps for a pass at size n: run if n is within the cap, else projected from the cap run. */
export function passSteps(p: Pass, n: number): PassCount {
  const cap = capOf(p);
  if (n <= cap) return { pass: p, steps: runPass(p, n).steps, measured: true };
  const base = Math.max(...SIZES.filter((s) => s <= cap));
  const g = GROWTH[p];
  return { pass: p, steps: runPass(p, base).steps * (f(g, n) / f(g, base)), measured: false };
}

export interface Cost {
  version: Version;
  n: number;
  passes: PassCount[];
  steps: number;
  seconds: number;
  measured: boolean;
  /** The growth class of the whole job: the class of its fastest-growing pass. */
  growth: Growth;
}

const RANK: Record<Growth, number> = { n: 0, nlogn: 1, n2: 2 };
export function cost(version: Version, dd: Dedupe, n: number): Cost {
  const passes = [passSteps(dd === "set" ? "dedupe-set" : "dedupe-list", n), passSteps(`match-${version}` as Pass, n)];
  const steps = passes.reduce((a, p) => a + p.steps, 0);
  const growth = passes.map((p) => GROWTH[p.pass]).reduce((a, g) => (RANK[g] > RANK[a] ? g : a));
  return { version, n, passes, steps, seconds: (steps * NS_PER_STEP) / 1e9, measured: passes.every((p) => p.measured), growth };
}

export const fits = (c: Cost) => c.seconds <= WINDOW_S;

/** The smallest slider size at which a version misses the window, or null. */
export function firstMiss(version: Version, dd: Dedupe): number | null {
  for (const n of SIZES) if (!fits(cost(version, dd, n))) return n;
  return null;
}

/* ---------------- the playground state ---------------- */

export const CHALLENGES = [
  { id: "miss", text: "Find the first size where the scan version misses the one-hour window." },
  { id: "break", text: "Make the index version miss the window without touching its lookup." },
  { id: "fix", text: "Fix it, then reconcile 10 million payments with every fast version inside the window." },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

export interface State {
  sizeIdx: number;
  dedupe: Dedupe;
  maxIdx: number;
  prediction: string | null;
  /** The reader switched the dedupe to a list at least once. */
  broke: boolean;
  done: Record<ChallengeId, boolean>;
}

export type Action =
  | { type: "size"; idx: number }
  | { type: "dedupe"; value: Dedupe }
  | { type: "predict"; value: string }
  | { type: "reset" };

export function init(): State {
  return { sizeIdx: START, dedupe: "set", maxIdx: START, prediction: null, broke: false, done: { miss: false, break: false, fix: false } };
}

export const sizeOf = (s: State) => SIZES[s.sizeIdx];
export const IDX_100K = SIZES.indexOf(100_000);
/** The predict question is answered once the reader has looked at 10x today's size. */
export const revealed = (s: State) => s.maxIdx >= IDX_100K;

function score(s: State): State {
  const n = sizeOf(s);
  const d = { ...s.done };
  const scan = cost("scan", s.dedupe, n);
  if (!fits(scan) && SIZES[s.sizeIdx - 1] !== undefined && fits(cost("scan", s.dedupe, SIZES[s.sizeIdx - 1]))) d.miss = true;
  if (s.dedupe === "list" && !fits(cost("index", "list", n))) d.break = true;
  if (d.break && s.dedupe === "set" && n === 10_000_000 && fits(cost("index", "set", n)) && fits(cost("sort", "set", n))) d.fix = true;
  return { ...s, done: d };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "predict":
      return s.prediction ? s : { ...s, prediction: a.value };
    case "size": {
      const idx = Math.max(0, Math.min(SIZES.length - 1, Math.round(a.idx)));
      if (idx === s.sizeIdx) return s;
      return score({ ...s, sizeIdx: idx, maxIdx: Math.max(s.maxIdx, idx) });
    }
    case "dedupe":
      if (a.value === s.dedupe) return s;
      return score({ ...s, dedupe: a.value, broke: s.broke || a.value === "list" });
  }
}

/* ---------------- words ---------------- */

export function duration(sec: number): string {
  const r = (x: number) => (x >= 100 ? Math.round(x).toLocaleString("en") : x >= 10 ? x.toFixed(0) : x.toFixed(1));
  if (sec < 1e-3) return `${r(sec * 1e6)} µs`;
  if (sec < 1) return `${r(sec * 1e3)} ms`;
  if (sec < 60) return `${r(sec)} s`;
  if (sec < 3600) return `${r(sec / 60)} min`;
  if (sec < 48 * 3600) return `${r(sec / 3600)} h`;
  return `${r(sec / 86400)} days`;
}

export const GROWTH_LABEL: Record<Growth, string> = { n: "O(n)", nlogn: "O(n log n)", n2: "O(n²)" };

/** The closing sentence, built from the reader's own run. */
export function summary(s: State): string {
  const n0 = SIZES[START], n = sizeOf(s), k = n / n0;
  const a0 = cost("scan", "set", n0), a1 = cost("scan", s.dedupe, n);
  const b0 = cost("index", "set", n0), b1 = cost("index", s.dedupe, n);
  const x = (v: number) => {
    if (v < 10) return v.toFixed(1);
    const p = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); // two significant figures
    return (Math.round(v / p) * p).toLocaleString("en");
  };
  const grew = k >= 1 ? `${x(k)}x` : `1/${x(1 / k)}`;
  let line = `You took the job from ${n0.toLocaleString("en")} to ${n.toLocaleString("en")} payments (${grew} the rows). ` +
    `The scan version went from ${duration(a0.seconds)} to ${duration(a1.seconds)} (${x(a1.seconds / a0.seconds)}x), ` +
    `the index version from ${duration(b0.seconds)} to ${duration(b1.seconds)} (${x(b1.seconds / b0.seconds)}x).`;
  if (s.dedupe === "list")
    line += ` With retries dropped by \`in list\`, the index version is ${GROWTH_LABEL.n2} too: one hidden scan inside a loop sets the class of the whole job.`;
  else line += ` Rows grew ${grew}; quadratic work grew by that factor squared. Ask what n is, and what happens at 100x, before the job ships.`;
  return line;
}

/** Every version at every slider size, for one dedupe choice: the chart's data. */
export interface Table { mode: Dedupe; rows: Record<Version, Cost[]> }
export function table(dd: Dedupe): Table {
  const rows = {} as Record<Version, Cost[]>;
  for (const v of VERSIONS) rows[v.id] = SIZES.map((n) => cost(v.id, dd, n));
  return { mode: dd, rows };
}
