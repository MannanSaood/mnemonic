// Expectation playground: 200 payouts a day, and the failures a person must handle.
//
// After this, the reader can answer: "If payouts start failing together, what happens to the
// average number of failures, and what happens to the worst day?"
// Core insight: averages add up whoever depends on whom, so grouping leaves the average alone.
// It changes the worst day completely, and the average gives no sign of it.
//
// Pure: a seeded generator draws the days, and the exact chances come from the same batches.

export const DAYS = 365, LONG_DAYS = 10_950, MAX_CAPACITY = 200;
export const BANKS = [
  { id: "home", label: "Home bank", payouts: 150 },
  { id: "abroad", label: "Bank abroad", payouts: 40 },
  { id: "fresh", label: "New accounts", payouts: 10 },
] as const;
export const CHANCES = [0.01, 0.02, 0.05, 0.1, 0.2] as const;

/** Which payouts succeed or fail together: none, groups of ten, or everything sent to one bank. */
export type Grouping = "single" | "tens" | "file";
export const GROUPINGS: { value: Grouping; label: string }[] = [
  { value: "single", label: "One by one" }, { value: "tens", label: "Files of 10" }, { value: "file", label: "One file per bank" },
];
export interface Batch { payouts: number; fails: number }

export function batches(chances: readonly number[], g: Grouping): Batch[] {
  return BANKS.flatMap((b, i) => {
    const size = g === "single" ? 1 : g === "tens" ? 10 : b.payouts;
    return Array.from({ length: b.payouts / size }, () => ({ payouts: size, fails: chances[i] }));
  });
}

export const average = (chances: readonly number[]) => BANKS.reduce((sum, b, i) => sum + b.payouts * chances[i], 0);

/** The exact chance of k failures in a day, for every k. Batches are independent of each other. */
export function dayChances(list: Batch[]): number[] {
  let chances = [1];
  for (const b of list) {
    const next = new Array<number>(chances.length + b.payouts).fill(0);
    chances.forEach((c, k) => { next[k] += c * (1 - b.fails); next[k + b.payouts] += c * b.fails; });
    chances = next;
  }
  return chances;
}
export const chanceOver = (list: Batch[], capacity: number) => dayChances(list).slice(capacity + 1).reduce((a, b) => a + b, 0);
export function enoughFor(list: Batch[], miss: number): number {
  const chances = dayChances(list);
  let over = 0;
  for (let k = chances.length - 1; k > 0; k--) if ((over += chances[k]) > miss) return k;
  return 0;
}

/** Small seeded generator (mulberry32), so a run can be repeated in a test. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draw a number of days: each batch fails or not, and a failed batch fails all of its payouts. */
export function simulate(list: Batch[], days: number, seed: number): number[] {
  const next = random(seed);
  return Array.from({ length: days }, () => list.reduce((n, b) => n + (next() < b.fails ? b.payouts : 0), 0));
}
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export const CHALLENGES = [
  { id: "same", text: "Run a year one by one and a year with one file per bank." },
  { id: "long", text: "Run 30 years of each and compare the averages." },
  { id: "cover", text: "With one file per bank, find a capacity that fails in at most one day of 200." },
] as const;

export type Prediction = "up" | "same" | "down";
export interface State {
  chances: number[];
  grouping: Grouping;
  capacity: number;
  seed: number;
  years: Partial<Record<Grouping, number[]>>;
  long: Record<Grouping, number> | null;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "group"; value: Grouping }
  | { type: "chance"; bank: number; by: 1 | -1 }
  | { type: "capacity"; value: number }
  | { type: "year" }
  | { type: "long" }
  | { type: "reset" };

export const init = (): State => ({
  chances: [0.01, 0.05, 0.2], grouping: "single", capacity: 8, seed: 1, years: {}, long: null,
  prediction: null, revealed: false, done: { same: false, long: false, cover: false },
});

function score(s: State): State {
  const both = !!s.years.single && !!s.years.file;
  const cover = s.grouping === "file" && !!s.years.file && s.capacity < MAX_CAPACITY && chanceOver(batches(s.chances, "file"), s.capacity) <= 0.005;
  return { ...s, revealed: s.revealed || both || !!s.long, done: { same: s.done.same || both, long: s.done.long || !!s.long, cover: s.done.cover || cover } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "group": return score({ ...s, grouping: a.value });
    case "chance": {
      const at = CHANCES.indexOf(s.chances[a.bank] as (typeof CHANCES)[number]) + a.by;
      if (at < 0 || at >= CHANCES.length) return s;
      // old runs used the old chances, so they no longer belong on the screen
      return { ...s, chances: s.chances.map((c, i) => (i === a.bank ? CHANCES[at] : c)), years: {}, long: null };
    }
    case "capacity": return score({ ...s, capacity: Math.max(0, Math.min(MAX_CAPACITY, Math.round(a.value))) });
    case "year": return score({ ...s, seed: s.seed + 1, years: { ...s.years, [s.grouping]: simulate(batches(s.chances, s.grouping), DAYS, s.seed) } });
    case "long": {
      const run = (g: Grouping, i: number) => mean(simulate(batches(s.chances, g), LONG_DAYS, s.seed * 31 + i));
      return score({ ...s, seed: s.seed + 1, long: { single: run("single", 0), tens: run("tens", 1), file: run("file", 2) } });
    }
    case "reset": return init();
  }
}
