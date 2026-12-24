// Pick the sort for the file: five sorts, four files, every comparison counted for real.
//
// After this, the reader can answer: which facts about my data (already in order, a few rows
// late, many equal keys, ties that must keep their order) decide which sort to use, and why does
// a quicksort that picks the first row as its pivot turn quadratic on a file that is already sorted?
//
// Each run sorts 48 rows for the bars, then 1,000 and 4,000 rows to measure how the comparisons
// grow. Nothing is estimated from a formula. Rows carry their original position, so broken ties
// can be counted. Plain state + a pure step function, so it can be tested without a browser.

export interface Row { key: number; seq: number }
export type Sort = "insertion" | "merge" | "heap" | "first" | "random";
export type File = "shuffled" | "sorted" | "late" | "ties";

export const SORTS: Record<Sort, { label: string; how: string }> = {
  insertion: { label: "Insertion", how: "Take the next row and move it left until it fits." },
  merge: { label: "Merge", how: "Merge neighbouring sorted pieces, then larger ones, through a second buffer." },
  heap: { label: "Heap", how: "Build a heap in the array, then move the largest row to the end each time." },
  first: { label: "Quick, first row", how: "Split around the first row, then sort each side." },
  random: { label: "Quick, random row", how: "Split around a random row, group the rows equal to it, then sort each side." },
};
export const FILES: Record<File, { label: string; short: string; about: string }> = {
  shuffled: { label: "Shuffled", short: "Shuffled", about: "Payments collected from 12 workers, in no particular order. Every timestamp is different." },
  sorted: { label: "Already in order", short: "In order", about: "A settlement file that arrives sorted by time." },
  late: { label: "Three rows late", short: "3 late", about: "An event stream in time order, except that three rows arrived late." },
  ties: { label: "Four statuses", short: "4 statuses", about: "Payments in time order, to be sorted by status. There are only four statuses, and rows with the same status must stay in time order." },
};
export const SORT_IDS = Object.keys(SORTS) as Sort[];
export const FILE_IDS = Object.keys(FILES) as File[];
export const SHOWN = 48, SMALL = 1_000, LARGE = 4_000;

/** A small seeded generator, so every run is repeatable. */
function rng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeFile(file: File, n: number): Row[] {
  const r = rng(n + 7), keys = Array.from({ length: n }, (_, i) => i + 1);
  if (file === "shuffled") {
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  } else if (file === "late") {
    for (const at of [0.2, 0.5, 0.75]) { // a row slides n/6 places towards the end
      const [k] = keys.splice(Math.floor(at * n), 1);
      keys.splice(Math.floor(at * n + n / 6), 0, k);
    }
  } else if (file === "ties") {
    for (let i = 0; i < n; i++) keys[i] = Math.ceil(((Math.floor(r() * 4) + 1) * n) / 4);
  }
  return keys.map((key, seq) => ({ key, seq }));
}

export interface Sorted { rows: Row[]; comparisons: number; extra: number }

/** Sort a copy and count every comparison of two rows. `snap` sees the array after each row or split. */
export function runSort(sort: Sort, input: Row[], snap: (a: Row[]) => void = () => {}): Sorted {
  const a = input.slice(), n = a.length;
  let comparisons = 0, extra = 0;
  const less = (x: Row, y: Row) => { comparisons++; return x.key < y.key; };
  const swap = (i: number, j: number) => { [a[i], a[j]] = [a[j], a[i]]; };

  if (sort === "insertion") {
    for (let i = 1; i < n; i++) {
      const row = a[i];
      let j = i;
      while (j > 0 && less(row, a[j - 1])) { a[j] = a[j - 1]; j--; }
      a[j] = row;
      snap(a);
    }
  } else if (sort === "merge") {
    extra = n;
    for (let width = 1; width < n; width *= 2) {
      for (let lo = 0; lo + width < n; lo += 2 * width) {
        const mid = lo + width, hi = Math.min(lo + 2 * width, n), out: Row[] = [];
        let i = lo, j = mid;
        while (i < mid && j < hi) out.push(less(a[j], a[i]) ? a[j++] : a[i++]); // equal: take the left one
        while (i < mid) out.push(a[i++]);
        while (j < hi) out.push(a[j++]);
        for (let k = 0; k < out.length; k++) a[lo + k] = out[k];
        snap(a);
      }
    }
  } else if (sort === "heap") {
    const down = (i: number, end: number) => {
      for (;;) {
        let c = 2 * i + 1;
        if (c >= end) return;
        if (c + 1 < end && less(a[c], a[c + 1])) c++;
        if (!less(a[i], a[c])) return;
        swap(i, c);
        i = c;
      }
    };
    for (let i = (n >> 1) - 1; i >= 0; i--) down(i, n);
    snap(a);
    for (let end = n - 1; end > 0; end--) { swap(0, end); down(0, end); snap(a); }
  } else if (sort === "first") {
    const todo: [number, number][] = [[0, n]];
    while (todo.length) {
      const [lo, hi] = todo.pop()!;
      if (hi - lo < 2) continue;
      let last = lo;
      for (let i = lo + 1; i < hi; i++) if (less(a[i], a[lo])) swap(++last, i);
      swap(lo, last);
      snap(a);
      todo.push([last + 1, hi], [lo, last]);
    }
  } else {
    const r = rng(n), todo: [number, number][] = [[0, n]];
    while (todo.length) {
      const [lo, hi] = todo.pop()!;
      if (hi - lo < 2) continue;
      const pivot = a[lo + Math.floor(r() * (hi - lo))].key;
      let lt = lo, gt = hi, i = lo;
      while (i < gt) {
        comparisons++; // one three-way comparison
        if (a[i].key < pivot) swap(lt++, i++);
        else if (a[i].key > pivot) swap(i, --gt);
        else i++;
      }
      snap(a);
      todo.push([gt, hi], [lo, lt]);
    }
  }
  return { rows: a, comparisons, extra };
}

/** Neighbours with equal keys that lost their original order. */
export const brokenTies = (rows: Row[]) => rows.filter((r, i) => i > 0 && rows[i - 1].key === r.key && rows[i - 1].seq > r.seq).length;

export interface Result { sort: Sort; file: File; small: number; large: number; growth: number; broken: number; extra: number }

const cache = new Map<string, Result>();
/** Run one sort on one file at two sizes. */
export function measure(sort: Sort, file: File): Result {
  const id = `${sort}/${file}`;
  let r = cache.get(id);
  if (!r) {
    const s = runSort(sort, makeFile(file, SMALL)), l = runSort(sort, makeFile(file, LARGE));
    r = { sort, file, small: s.comparisons, large: l.comparisons, growth: l.comparisons / s.comparisons, broken: file === "ties" ? brokenTies(l.rows) : 0, extra: l.extra };
    cache.set(id, r);
  }
  return r;
}

export type Verdict = "fits" | "quadratic" | "ties";
export const verdict = (r: Result): Verdict => (r.growth > 10 ? "quadratic" : r.broken ? "ties" : "fits");
/** The sort that suits a file with the fewest comparisons. */
export const cheapest = (file: File): Sort =>
  SORT_IDS.filter((s) => verdict(measure(s, file)) === "fits").sort((x, y) => measure(x, file).large - measure(y, file).large)[0];

const FRAMES = 40;
/** The array at up to 40 moments of the sort, first and last included. */
export function frames(sort: Sort, file: File): number[][] {
  const start = makeFile(file, SHOWN), all = [start.map((r) => r.key)];
  runSort(sort, start, (a) => all.push(a.map((r) => r.key)));
  if (all.length <= FRAMES) return all;
  return Array.from({ length: FRAMES }, (_, i) => all[Math.round((i * (all.length - 1)) / (FRAMES - 1))]);
}

export type Prediction = "same" | "four" | "sixteen";
export interface State {
  file: File;
  sort: Sort;
  ran: Result | null; // the run on screen
  frame: number;
  results: Partial<Record<string, Result>>; // by "sort/file"
  own: number; // runs the reader started one at a time
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({ file: "shuffled", sort: "first", ran: null, frame: 0, results: {}, own: 0, prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "file"; file: File }
  | { type: "sort"; sort: Sort }
  | { type: "run"; instant?: boolean }
  | { type: "frame"; frame: number }
  | { type: "all" }
  | { type: "reset" };

export const lastFrame = (s: State) => frames(s.sort, s.file).length - 1;
const key = (sort: Sort, file: File) => `${sort}/${file}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "file": return a.file === s.file ? s : { ...s, file: a.file, ran: null, frame: 0 };
    case "sort": return a.sort === s.sort ? s : { ...s, sort: a.sort, ran: null, frame: 0 };
    case "run": {
      const r = measure(s.sort, s.file);
      return {
        ...s, ran: r, frame: a.instant ? lastFrame(s) : 0, own: s.own + 1,
        results: { ...s.results, [key(s.sort, s.file)]: r },
        revealed: s.revealed || (s.sort === "first" && s.file === "sorted"),
      };
    }
    case "frame": return s.ran ? { ...s, frame: Math.max(0, Math.min(lastFrame(s), a.frame)) } : s;
    case "all": {
      const results = { ...s.results };
      for (const f of FILE_IDS) for (const o of SORT_IDS) results[key(o, f)] = measure(o, f);
      return { ...s, results, revealed: true };
    }
    case "reset": return init();
  }
}

const n0 = (x: number) => Math.round(x).toLocaleString("en");
export const times = (x: number) => `×${x.toFixed(x < 9.95 ? 1 : 0)}`;

/** One line on why this run went the way it did. */
export function why(r: Result): string {
  const v = verdict(r);
  if (r.sort === "first") {
    if (r.file === "sorted") return "The first row is the smallest, so every split puts nothing on one side and all the other rows on the other. Each split removes one row.";
    if (r.file === "late") return "Almost every first row is the smallest one left, so most splits remove a single row.";
    if (r.file === "ties") return "No row is smaller than an equal pivot, so equal rows all land on one side. Within a status, each split removes one row.";
    return "In a shuffled file the first row is as good as a random one, so the splits are fairly even. Nothing here warns you about the other files.";
  }
  if (r.sort === "insertion") {
    if (r.file === "sorted") return "Every row is already in place, so it takes one comparison per row.";
    if (r.file === "late") return "Only the late rows cause work. Everything else takes one comparison per row.";
    return "A row has to pass every larger row before it, about a quarter of n² comparisons in a shuffled file.";
  }
  if (r.sort === "merge") return r.file === "ties"
    ? "On a tie the merge takes the row from the left piece, so equal rows never overtake each other. It pays with a second buffer."
    : "The pieces are halved the same way whatever the file holds, so the cost moves by less than a factor of two. It pays with a second buffer.";
  if (r.sort === "heap") return v === "ties"
    ? "It is fast here, and moving rows between the root and the end of the array scatters equal rows."
    : "The cost barely depends on the data, and it needs no second buffer. It gains little from a file that is already in order.";
  return v === "ties"
    ? "Rows equal to the pivot are finished after one pass, so four statuses take a few passes. The swaps still scatter equal rows."
    : "A random row splits any file fairly evenly, sorted or not, so the order of the file stops mattering.";
}

/** The closing sentence, from the reader's own runs. */
export function summary(s: State): string {
  const all = Object.values(s.results) as Result[];
  if (!all.length) return "";
  const good = all.filter((r) => verdict(r) === "fits").length;
  const head = `${good} of ${all.length} ${all.length === 1 ? "run" : "runs"} suited the file.`;
  const f = s.file, best = cheapest(f), mine = s.results[key(s.sort, f)];
  const line = mine && mine.sort !== best
    ? ` On "${FILES[f].label}", ${SORTS[mine.sort].label.toLowerCase()} used ${n0(mine.large)} comparisons for ${n0(LARGE)} rows. ${SORTS[best].label} needs ${n0(measure(best, f).large)}${verdict(mine) === "ties" ? " and keeps ties in order" : ""}.`
    : mine ? ` On "${FILES[f].label}", ${SORTS[best].label.toLowerCase()} is the cheapest of the five that fits, with ${n0(mine.large)} comparisons for ${n0(LARGE)} rows.` : "";
  const same = all.filter((r) => r.sort === s.sort);
  const spread = same.length > 1 ? ` ${SORTS[s.sort].label} ranged from ${n0(Math.min(...same.map((r) => r.large)))} to ${n0(Math.max(...same.map((r) => r.large)))} comparisons on the files you gave it, with the same code and the same number of rows.` : "";
  return `${head}${line}${spread} Ask what is true of the data before you ask which sort is fastest.`;
}
