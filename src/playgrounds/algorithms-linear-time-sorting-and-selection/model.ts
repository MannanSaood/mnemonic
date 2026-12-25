// The one in the middle: fifteen request times in no order, and a question about one position.
//
// After this, the reader can answer: why does a median need no full sort, what do bad pivots cost,
// and when can you find it without comparing any two values?
//
// The reader picks a pivot. Everything still in play is compared with it once and goes to its left
// or right. Only the side that contains the wanted position stays in play.
// Plain state + a pure step function, so it can be tested without a browser.

export const TIMES: readonly number[] = [41, 18, 7, 52, 29, 35, 12, 60, 23, 46, 9, 31, 55, 15, 38];
export const N = TIMES.length;
export type Target = "median" | "top";
/** The wanted index in sorted order, counted from 0. */
export const K: Record<Target, number> = { median: 7, top: 12 };
export type Prediction = "one" | "both" | "all";
export type Unit = "ms" | "us";
export interface Split { pivot: number; compared: number; out: number }
export interface State {
  row: number[]; // the values, rearranged by the splits so far
  lo: number; // in play: row[lo] up to, not including, row[hi]
  hi: number;
  target: Target;
  splits: Split[];
  found: boolean;
  seed: number;
  unit: Unit;
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "pick"; index: number }
  | { type: "rest"; how: "random" | "fastest" }
  | { type: "target"; value: Target }
  | { type: "unit"; value: Unit }
  | { type: "again" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const wanted = (t: Target) => (t === "median" ? "the 8th fastest" : "the 13th fastest");
const fresh = (target: Target) => ({
  row: [...TIMES], lo: 0, hi: N, target, splits: [] as Split[], found: false,
  note: `You want ${wanted(target)} of 15. The marker shows its place. Press any bar to split the row around it.`,
});
export const init = (): State => ({ ...fresh("median"), seed: 7, unit: "ms", prediction: null, revealed: false });
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function split(s: State, index: number): State {
  if (s.found || index < s.lo || index >= s.hi) return s;
  const k = K[s.target], pivot = s.row[index], part = s.row.slice(s.lo, s.hi);
  const low = part.filter((v) => v < pivot), high = part.filter((v) => v > pivot);
  const row = [...s.row.slice(0, s.lo), ...low, pivot, ...high, ...s.row.slice(s.hi)];
  const at = s.lo + low.length, compared = part.length - 1;
  let lo = at, hi = at + 1;
  if (k < at) { lo = s.lo; hi = at; } else if (k > at) { lo = at + 1; hi = s.hi; }
  const found = at === k, out = found ? part.length - 1 : part.length - (hi - lo);
  const note = found
    ? `${pivot} ms landed on the marked place, so it is ${wanted(s.target)}. ${s.target === "top" ? "It and the two values to its right are the three slowest. " : ""}Nobody put the other values in order.`
    : `${many(low.length, "value")} went left of ${pivot} and ${many(high.length, "value")} right. The marked place is on the ${k < at ? "left" : "right"}, so ${many(out, "value")} ${out === 1 ? "is" : "are"} out. ${hi - lo} stay.`;
  return { ...s, row, lo, hi, found, splits: [...s.splits, { pivot, compared, out }], note, revealed: true };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "pick": return split(s, a.index);
    case "rest": {
      let t = s;
      while (!t.found) {
        const seed = (t.seed * 1103515245 + 12345) % 2147483648;
        const part = t.row.slice(t.lo, t.hi);
        const index = a.how === "fastest" ? t.lo + part.indexOf(Math.min(...part)) : t.lo + Math.floor((seed / 2147483648) * (t.hi - t.lo));
        t = { ...split(t, index), seed };
      }
      return t;
    }
    case "target": return a.value === s.target ? s : { ...s, ...fresh(a.value) };
    case "unit": return { ...s, unit: a.value };
    case "again": return { ...s, ...fresh(s.target) };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

export const compared = (s: State) => s.splits.reduce((n, x) => n + x.compared, 0);

/** Comparisons a merge sort makes on the same row, counted. */
export function sortComparisons(row: readonly number[] = TIMES): number {
  let n = 0;
  const sort = (v: readonly number[]): number[] => {
    if (v.length < 2) return [...v];
    const a = sort(v.slice(0, v.length >> 1)), b = sort(v.slice(v.length >> 1)), out: number[] = [];
    while (a.length && b.length) { n++; out.push(b[0] < a[0] ? b.shift()! : a.shift()!); }
    return [...out, ...a, ...b];
  };
  sort(row);
  return n;
}

/** Find the same position by counting: one addition per value, then walk the counters. */
export function counting(target: Target, unit: Unit) {
  const scale = unit === "ms" ? 1 : 1000, counts = new Uint32Array(60 * scale + 1);
  for (const t of TIMES) counts[t * scale]++;
  let k = K[target], at = 0;
  while (k >= counts[at]) k -= counts[at++];
  return { value: at / scale, added: N, read: at + 1, counters: counts.length };
}

/** Work for n values. The sort is the floor for comparisons, the split an average over random pivots. */
export function atScale(target: Target, n: number) {
  const a = (K[target] + 0.5) / N;
  return {
    sort: n * Math.log2(n) - n * Math.LOG2E,
    split: 2 * n * (1 - a * Math.log(a) - (1 - a) * Math.log(1 - a)),
    count: n,
  };
}

/** The last sentence, from the reader's own run. */
export function summary(s: State): string {
  const c = compared(s), full = sortComparisons(), first = s.splits[0];
  const verdict = c < full
    ? `Sorting all 15 takes ${full}.`
    : `Sorting all 15 takes ${full}, so these pivots were worse than a sort. Each one removed too little.`;
  return `You found ${s.target === "median" ? "the median" : "the 13th fastest"}, ${s.row[K[s.target]]} ms, with ${many(s.splits.length, "split")} and ${c} comparisons. ${verdict} Your first pivot, ${first.pivot} ms, put ${many(first.out, "value")} out of the running at once. A split that drops a good part each time makes the whole search cost about as much as reading the list a few times.`;
}
