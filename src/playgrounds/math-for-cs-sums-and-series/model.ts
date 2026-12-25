// Sums playground: what does a job write in total if every step writes everything so far?
//
// After this, the reader can answer: "Each step of my loop costs more than the one before. How many
// times the last step is the whole bill?"
// Core insight: measure the total in last steps. If the steps grow by a fixed amount, the total is
// half as many last steps as there are steps, and that number keeps rising. If the steps grow by a
// factor, it stays below factor / (factor - 1), which is 2 for doubling, however long the job runs.
//
// A service keeps entries in memory and saves a full snapshot now and then. The fixed rule saves
// after every `gap` new entries. The growing rule saves when the state is `factor` times as large
// as at the last snapshot. Entries written are counted exactly. Pure and deterministic.

export const TOTALS = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000, 20_000_000] as const;
export const GAPS = [10_000, 100_000] as const, FACTORS = [2, 1.5, 1.25] as const;
export const FIRST = 10_000, BYTES = 100;

/** Entries written by each snapshot while the state grows to n. */
export function fixed(n: number, gap: number): number[] {
  return Array.from({ length: Math.floor(n / gap) }, (_, i) => (i + 1) * gap);
}
export function growing(n: number, factor: number): number[] {
  const out: number[] = [];
  for (let at = FIRST; at <= n; at = Math.ceil(at * factor)) out.push(at);
  return out;
}
export interface Bill { snapshots: number; last: number; total: number; inLast: number }
export function bill(sizes: number[]): Bill {
  const total = sizes.reduce((t, x) => t + x, 0), last = sizes.at(-1) ?? 0;
  return { snapshots: sizes.length, last, total, inLast: last ? total / last : 0 };
}

/** Share of the state written since the last snapshot at the worst moment: what a crash replays. */
export const worstShare = (rule: { gap: number } | { factor: number }, n: number) =>
  "gap" in rule ? rule.gap / n : 1 - 1 / rule.factor;

/** Rows of a packed staircase with k steps: each long bar shares a row with the short one it fits. */
export function pairs(k: number, rows: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r <= k / 2 && r < rows; r++) out.push(r === 0 ? [1] : 2 * r === k ? [0.5] : [(k - r) / k, r / k]);
  return out;
}

/** A piece of a packed bar: row, start and length, as fractions of the last snapshot. */
export interface Piece { row: number; from: number; len: number; bar: number }
/** Lay the bars end to end, longest first, and break the line at the length of the last one. */
export function pack(sizes: number[]): Piece[] {
  const last = sizes.at(-1) ?? 1, out: Piece[] = [];
  let pos = 0;
  for (let bar = sizes.length - 1; bar >= 0; bar--) {
    let left = sizes[bar] / last;
    while (left > 1e-9) {
      const row = Math.floor(pos + 1e-9), from = Math.max(0, pos - row), len = Math.min(left, 1 - from);
      out.push({ row, from, len, bar });
      pos += len; left -= len;
    }
  }
  return out;
}

export const CHALLENGES = [
  { id: "pack", text: "Pack the bars and compare how much of each panel they fill." },
  { id: "long", text: "Grow the state to 10 million entries or more." },
  { id: "gap", text: "Give the fixed rule a gap ten times larger. Is it cheaper than doubling now?" },
  { id: "replay", text: "Let a crash replay at most a fifth of the state, and stay below 5 last snapshots." },
] as const;
type Done = Record<(typeof CHALLENGES)[number]["id"], boolean>;

export type Prediction = "two" | "ten" | "hundreds";
export interface State {
  total: number; // index into TOTALS
  gap: (typeof GAPS)[number];
  factor: (typeof FACTORS)[number];
  packed: boolean;
  prediction: Prediction | null;
  revealed: boolean;
  done: Done;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "total"; value: number }
  | { type: "gap"; value: State["gap"] }
  | { type: "factor"; value: State["factor"] }
  | { type: "pack" }
  | { type: "reset" };

export const init = (): State => ({
  total: 2, gap: 10_000, factor: 2, packed: false, prediction: null, revealed: false,
  done: { pack: false, long: false, gap: false, replay: false },
});

function score(s: State): State {
  const n = TOTALS[s.total];
  return {
    ...s, revealed: s.revealed || (n === 10_000_000 && s.gap === 10_000),
    done: {
      pack: s.done.pack || s.packed,
      long: s.done.long || n >= 10_000_000,
      gap: s.done.gap || s.gap === 100_000,
      replay: s.done.replay || s.factor === 1.25,
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "total": return score({ ...s, total: Math.max(0, Math.min(TOTALS.length - 1, Math.round(a.value))) });
    case "gap": return score({ ...s, gap: a.value });
    case "factor": return score({ ...s, factor: a.value });
    case "pack": return score({ ...s, packed: !s.packed });
    case "reset": return init();
  }
}
