// Sampling playground: the same number of rows read from a small table and from a huge one.
//
// After this, the reader can answer: "How many rows must I check, and does it depend on the
// size of the table?"
// Core insight: the number of random rows sets how far an estimate strays, the size of the
// table does not, and four times the rows halve the distance. It only works for random rows.
//
// Pure: a seeded generator draws the audits.

export const TRUTH = 0.02, MARGIN = 0.01, AUDITS = 1000, BINS = 32, BIN = 0.0025;
export const TABLES = [{ id: "small", rows: 5_000 }, { id: "large", rows: 40_000_000 }] as const;
export const READS = [50, 200, 800, 3_200, 12_800, 51_200] as const;
/** The import broke old invoices more often: 8% of the oldest fifth, 0.5% of the rest, 2% overall. */
export const OLD_SHARE = 0.2, OLD_WRONG = 0.08, NEW_WRONG = 0.005;

export type Pick = "random" | "newest";
export interface Run { read: number; pick: Pick; reports: number[]; reach: number; missed: number }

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

/** How many of n random rows are wrong. Jumps from one wrong row to the next, so it is fast. */
function wrongAmong(n: number, chance: number, next: () => number): number {
  let at = 0, wrong = 0;
  for (;;) {
    at += Math.floor(Math.log(1 - next()) / Math.log(1 - chance)) + 1;
    if (at > n) return wrong;
    wrong++;
  }
}

/** The newest n rows are the same rows in every audit, so every audit gives the same answer. */
export function newestRate(rows: number, n: number): number {
  const read = Math.min(n, rows), fresh = Math.min(read, rows * (1 - OLD_SHARE));
  return Math.round(fresh * NEW_WRONG + (read - fresh) * OLD_WRONG) / read;
}

export function audit(rows: number, read: number, pick: Pick, seed: number): Run {
  const next = random(seed);
  const one = () => (read >= rows ? TRUTH : pick === "newest" ? newestRate(rows, read) : wrongAmong(read, TRUTH, next) / read);
  const reports = Array.from({ length: AUDITS }, one);
  const off = reports.map((r) => Math.abs(r - TRUTH)).sort((a, b) => a - b);
  return { read: Math.min(read, rows), pick, reports, reach: off[Math.ceil(AUDITS * 0.95) - 1], missed: off.filter((d) => d > MARGIN + 1e-9).length };
}

/** Chebyshev, for any true rate: the chance that n random rows miss by the margin or more. */
export const provenLimit = (n: number) => Math.min(1, 1 / (4 * n * MARGIN * MARGIN));

export function histogram(reports: number[]): number[] {
  const bins = new Array<number>(BINS).fill(0);
  for (const r of reports) bins[Math.min(BINS - 1, Math.floor(r / BIN + 1e-9))]++;
  return bins;
}

export const CHALLENGES = [
  { id: "halve", text: "Read 200, then 800, then 3,200 random rows. Compare the three lines of the table." },
  { id: "enough", text: "Find the smallest number of random rows for which at most 50 of 1,000 reports on the large customer miss." },
  { id: "biased", text: "Get 1,000 reports that all agree with each other and are all wrong." },
] as const;

export type Prediction = "small" | "same" | "large";
export interface State {
  read: number;
  pick: Pick;
  seed: number;
  runs: Run[] | null;
  history: { read: number; small: number; large: number }[];
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "read"; value: number }
  | { type: "pick"; value: Pick }
  | { type: "run" }
  | { type: "reset" };

export const init = (): State => ({
  read: 800, pick: "random", seed: 11, runs: null, history: [], prediction: null, revealed: false,
  done: { halve: false, enough: false, biased: false },
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "read": return (READS as readonly number[]).includes(a.value) ? { ...s, read: a.value, runs: null } : s;
    case "pick": return { ...s, pick: a.value, runs: null };
    case "run": {
      const runs = TABLES.map((t, i) => audit(t.rows, s.read, s.pick, s.seed * 97 + i));
      const fair = s.pick === "random", large = runs[1];
      const history = fair
        ? [...s.history.filter((h) => h.read !== s.read), { read: s.read, small: runs[0].reach, large: large.reach }].sort((x, y) => x.read - y.read)
        : s.history;
      const seen = (n: number) => history.some((h) => h.read === n);
      return {
        ...s, runs, history, seed: s.seed + 1, revealed: s.revealed || (fair && s.read < TABLES[0].rows),
        done: {
          halve: s.done.halve || (seen(200) && seen(800) && seen(3_200)),
          enough: s.done.enough || (fair && s.read === 800 && large.missed <= AUDITS / 20),
          biased: s.done.biased || (!fair && large.missed === AUDITS),
        },
      };
    }
    case "reset": return init();
  }
}
