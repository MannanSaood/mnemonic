// Fill one set: 60 counters that fit in the cache many times over, and a row length that decides
// whether they can stay there.
//
// After this, the reader can answer: how can a loop over a few kilobytes miss on every read while
// most of the cache is empty, and why do power-of-two row lengths cause it?
//
// A rate limiter keeps one row of counters per second for the last 60 seconds. A check reads one
// tenant's counter in every row. The cache is a 32 KiB L1: 64 sets of 8 ways, 64-byte lines, LRU.
// The address alone picks the set: bits 0-5 are the offset in the line, bits 6-11 the set, and
// the rest is the tag. "Any line" is a counterfactual cache of the same size with no sets.
// Simplifications: exact LRU (real caches approximate it), no prefetcher, nothing else uses the
// cache, reads are timed one after another at 4 cycles for a hit and 14 for a trip to L2.
// Plain state + a pure step function, so it can be tested without a browser.

export const LINE = 64;
export const SETS = 64;
export const WAYS = 8;
export const ROWS = 60;
export const ELEM = 8;
export const TENANT = 17;
export const CYCLES = { hit: 4, miss: 14 } as const;
export const MIN_ROW = 480;
export const MAX_ROW = 1100;

export type Kind = "sets" | "any";
export type Prediction = "none" | "some" | "all";
export interface Result { row: number; kind: Kind; firstMisses: number; laterMisses: number; setsUsed: number }
export interface State {
  /** Counters per row: the distance between two reads is row × 8 bytes. */
  row: number;
  kind: Kind;
  results: Result[];
  prediction: Prediction | null;
}
export type Action =
  | { type: "row"; value: number }
  | { type: "kind"; value: Kind }
  | { type: "check" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const address = (row: number, second: number) => (second * row + TENANT) * ELEM;
export const split = (addr: number) => ({
  offset: addr % LINE,
  set: Math.floor(addr / LINE) % SETS,
  tag: Math.floor(addr / LINE / SETS),
});

/** For each of the 64 sets, how many of the 60 counters' lines belong to it. */
export function towers(row: number): number[] {
  const out = Array<number>(SETS).fill(0);
  for (let s = 0; s < ROWS; s++) out[split(address(row, s)).set]++;
  return out;
}

/** Run the check twice on a cold cache and count the misses of each pass. */
export function measure(row: number, kind: Kind): Result {
  const cap = kind === "sets" ? WAYS : WAYS * SETS;
  const sets = new Map<number, number[]>();
  const pass = () => {
    let misses = 0;
    for (let s = 0; s < ROWS; s++) {
      const addr = address(row, s), line = Math.floor(addr / LINE), set = kind === "sets" ? split(addr).set : 0;
      const held = sets.get(set) ?? [];
      if (!held.includes(line)) misses++;
      sets.set(set, [line, ...held.filter((l) => l !== line)].slice(0, cap));
    }
    return misses;
  };
  const firstMisses = pass(), laterMisses = pass();
  return { row, kind, firstMisses, laterMisses, setsUsed: towers(row).filter((n) => n > 0).length };
}

export const cycles = (r: Result) => r.laterMisses * CYCLES.miss + (ROWS - r.laterMisses) * CYCLES.hit;

export const init = (): State => ({ row: 500, kind: "sets", results: [], prediction: null });

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "row": return { ...st, row: Math.min(MAX_ROW, Math.max(MIN_ROW, Math.round(a.value))) };
    case "kind": return { ...st, kind: a.value };
    case "check": {
      const r = measure(st.row, st.kind);
      return { ...st, results: [r, ...st.results.filter((x) => x.row !== r.row || x.kind !== r.kind)].slice(0, 8) };
    }
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

export const found = (st: State) => {
  const real = st.results.filter((r) => r.kind === "sets");
  return {
    thrash: real.some((r) => r.laterMisses === ROWS && r.row !== 512),
    smallest: real.some((r) => r.row === 513 && r.laterMisses === 0),
    counterfactual: st.results.some((r) => r.kind === "any" && r.row === 512),
  };
};

/** The reader's worst and best measured rows on the real cache, once they differ. */
export function compare(st: State): { worst: Result; best: Result } | null {
  const real = st.results.filter((r) => r.kind === "sets");
  if (real.length < 2) return null;
  const worst = real.reduce((a, b) => (b.laterMisses > a.laterMisses ? b : a));
  const best = real.reduce((a, b) => (b.laterMisses < a.laterMisses ? b : a));
  return worst.laterMisses > best.laterMisses ? { worst, best } : null;
}
