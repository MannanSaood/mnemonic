// Caching and buffering: a file service whose traffic doubles while its database stays the same.
//
// After this, the reader can answer: the cache already hits 98% of the time. Is there anything left to
// gain? And what do I pay for collecting small writes into large ones?
// Insight: the database sees only the misses, so 98% to 99% halves its reads. A write buffer turns
// thousands of small writes into one, and whatever sits in it is lost when the process dies.
//
// Every download looks up one file (cached, LRU) and records when the file was last read (one update).
// 10,000 files with Zipf popularity. The LRU hit rate comes from Che's approximation: a file is in the
// cache if it was asked for within the last T requests, with T chosen so that the expected number of
// such files equals the cache size. The buffer keeps one entry per file, so repeated reads merge.
// "Busy connections" = statements per second x time each takes. Pure functions, tested.

export const FILES = 10_000;
const ZIPF = 1.3;
export const LIMIT = 5;            // connections the database can keep busy
export const LOAD_MS = 20;         // one lookup in the database
export const UPDATE_MS = 0.5;      // one single-row update
export const BATCH_MS = 5;         // fixed cost of a batch statement
export const BATCH_ROW_MS = 0.02;  // and per row in it
export const HIT_US = 10;
export const TODAY = 4000;         // downloads per second

const POPULARITY = (() => {
  const w = Array.from({ length: FILES }, (_, i) => (i + 1) ** -ZIPF), sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
})();
/** Expected number of different files among n requests. */
export const distinct = (n: number) => POPULARITY.reduce((a, p) => a + 1 - Math.exp(-p * n), 0);

export const SIZES = [1000, 2000, 5000, 7000, 8000] as const;
export type Size = (typeof SIZES)[number];
const memo = new Map<number, number>();
export function missRate(size: number): number {
  const known = memo.get(size);
  if (known !== undefined) return known;
  let lo = 0, hi = 1e7;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (distinct(mid) < size) lo = mid; else hi = mid; }
  const miss = POPULARITY.reduce((a, p) => a + p * Math.exp(-p * lo), 0);
  memo.set(size, miss);
  return miss;
}

export type Flush = "0" | "0.1" | "1" | "10";  // seconds between flushes, 0 = no buffer
export interface Setup { size: Size; flush: Flush; doubled: boolean; fastHits: boolean }
export const START: Setup = { size: 5000, flush: "0", doubled: false, fastHits: false };

export interface Result {
  rate: number; miss: number; loads: number; meanUs: number;
  writes: number; rows: number; atRisk: number; readBusy: number; writeBusy: number; busy: number;
}
export function evaluate(s: Setup): Result {
  const rate = s.doubled ? 2 * TODAY : TODAY, miss = missRate(s.size), loads = rate * miss, every = Number(s.flush);
  const rows = every ? distinct(rate * every) : 1, writes = every ? 1 / every : rate;
  const readBusy = (loads * LOAD_MS) / 1000, writeBusy = (writes * (every ? BATCH_MS + rows * BATCH_ROW_MS : UPDATE_MS)) / 1000;
  return {
    rate, miss, loads, writes, rows, readBusy, writeBusy, busy: readBusy + writeBusy,
    meanUs: miss * LOAD_MS * 1000 + (1 - miss) * (s.fastHits ? HIT_US / 2 : HIT_US),
    atRisk: every ? rows : 0,
  };
}

export type GoalId = "half" | "fits" | "careful";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "half", text: "Half the database lookups of the 5,000-file cache" },
  { id: "fits", text: `Twice the traffic with at most ${LIMIT} busy connections` },
  { id: "careful", text: "Twice the traffic, under the limit, and at most 0.1 s of updates at risk" },
];
export function met(s: Setup): GoalId[] {
  const r = evaluate(s), out: GoalId[] = [], fits = s.doubled && r.busy <= LIMIT;
  if (r.miss <= 0.51 * missRate(5000)) out.push("half");
  if (fits) out.push("fits");
  if (fits && s.flush === "0.1") out.push("careful");
  return out;
}

export type Guess = "one" | "half" | "none";
export interface State { guess: Guess | null; setup: Setup; revealed: boolean; lost: { updates: number; seconds: number } | null; goals: GoalId[] }
export type Action = { type: "guess"; value: Guess } | { type: "set"; patch: Partial<Setup> } | { type: "crash" } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: START, revealed: false, lost: null, goals: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "set": {
      const setup = { ...s.setup, ...a.patch };
      return { ...s, setup, lost: null, revealed: s.revealed || setup.size >= 7000, goals: [...new Set([...s.goals, ...met(setup)])] };
    }
    case "crash": return { ...s, lost: { updates: Math.round(evaluate(s.setup).atRisk), seconds: Number(s.setup.flush) } };
    case "reset": return init();
  }
}
