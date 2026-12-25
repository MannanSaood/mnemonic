// After this, the reader can answer: at which probability should a program act? (Where the expected
// cost of letting it pass equals the cost of acting: alarm / (alarm + miss). With equal costs that
// is 50%. With a miss 100 times dearer it is about 1%.)
//
// 5,000 invented payments from a fixed seed. The score of each is an honest probability: among the
// payments marked 20%, about 20% are false. All costs are counted from the payments.

export interface Payment { p: number; bad: boolean }
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const next = rng(3);
export const PAYMENTS: Payment[] = Array.from({ length: 5000 }, () => {
  const p = next() ** 9;
  return { p, bad: next() < p };
});
export const BAD = PAYMENTS.filter((x) => x.bad).length;
export const MISS_COSTS = [5, 50, 100, 500] as const, ALARM_COSTS = [1, 5, 20, 50] as const;

export interface Count { caught: number; missed: number; alarms: number }
/** Counts for each whole percent of the line, worked out once. Act when p is at or above the line. */
const COUNTS: Count[] = Array.from({ length: 101 }, (_, t) => {
  const c = { caught: 0, missed: 0, alarms: 0 };
  for (const x of PAYMENTS) {
    if (x.p * 100 >= t) { if (x.bad) c.caught++; else c.alarms++; } else if (x.bad) c.missed++;
  }
  return c;
});
export const count = (line: number) => COUNTS[line];
export const euros = (c: Count, miss: number, alarm: number) => c.missed * miss + c.alarms * alarm;
export const costAt = (line: number, miss: number, alarm: number) => euros(COUNTS[line], miss, alarm);
/** The cheapest whole percent on these payments. */
export function cheapest(miss: number, alarm: number): number {
  let best = 0;
  for (let t = 1; t <= 100; t++) if (costAt(t, miss, alarm) < costAt(best, miss, alarm)) best = t;
  return best;
}
/** What the costs alone say, without looking at any payment. */
export const formula = (miss: number, alarm: number) => (100 * alarm) / (alarm + miss);

export const BINS = 20;
export const HIST = Array.from({ length: BINS }, (_, i) => {
  const inBin = PAYMENTS.filter((x) => Math.min(BINS - 1, Math.floor(x.p * BINS)) === i);
  return { bad: inBin.filter((x) => x.bad).length, good: inBin.filter((x) => !x.bad).length };
});

export interface State { line: number; miss: number; alarm: number; guess: string | null; moved: boolean; shown: boolean; seen: string[] }
export type Action =
  | { type: "guess"; value: string } | { type: "line"; value: number } | { type: "miss"; value: number }
  | { type: "alarm"; value: number } | { type: "show" } | { type: "reset" };
export const init = (): State => ({ line: 50, miss: 100, alarm: 1, guess: null, moved: false, shown: false, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.shown ? s : { ...s, guess: a.value };
    case "line": return { ...s, line: a.value, moved: true };
    case "miss": return { ...s, miss: a.value };
    case "alarm": return { ...s, alarm: a.value };
    case "show": {
      const key = `${s.miss}/${s.alarm}`;
      return { ...s, line: cheapest(s.miss, s.alarm), shown: true, seen: s.seen.includes(key) ? s.seen : [...s.seen, key] };
    }
    case "reset": return init();
  }
}
export const euro = (n: number) => `€${Math.round(n).toLocaleString("en-US")}`;
