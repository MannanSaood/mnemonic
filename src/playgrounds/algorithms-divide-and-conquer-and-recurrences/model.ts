// After this, the reader can answer: what does splitting a problem buy, and what has to be cheap
// for it to pay? All pairs of 16 events are drawn as cells. Splitting only sorts the pairs into
// blocks. The saving comes when both halves of a block arrive sorted, because then one walk along
// the edge of the block replaces every comparison inside it.

export const N = 16;
export const PAIRS = (N * (N - 1)) / 2;
export const MAX_SPLITS = 4;

export const ARRIVALS = {
  near: [1, 2, 4, 3, 5, 6, 7, 9, 8, 10, 11, 13, 12, 14, 15, 16],
  mixed: [6, 3, 11, 1, 8, 14, 2, 9, 5, 16, 4, 12, 7, 10, 15, 13],
  reversed: [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
};
export type Order = keyof typeof ARRIVALS;
export type Join = "all" | "sorted";
export type Prediction = "half" | "inside" | "same";

/** One cell of the grid: the pair (row, col). Inside a sorted join, rows and columns are in sorted order. */
export interface Cell { row: number; col: number; level: number; wrong: boolean; compared: boolean }
export interface Level { joins: number; size: number; comparisons: number }
export interface Count { cells: Cell[]; levels: Level[]; rest: number; comparisons: number; wrong: number }

/** Counts the wrong pairs after `splits` rounds of halving, and records which pairs were compared. */
export function count(seqs: number[], splits: number, join: Join): Count {
  const cells: Cell[] = [], levels: Level[] = [];
  let rest = 0;
  const visit = (lo: number, hi: number, depth: number): number[] => {
    if (depth === splits || hi - lo < 2) {
      for (let r = lo; r < hi; r++) for (let c = r + 1; c < hi; c++) {
        cells.push({ row: r, col: c, level: 0, wrong: seqs[c] < seqs[r], compared: true });
        rest++;
      }
      return seqs.slice(lo, hi).sort((a, b) => a - b);
    }
    const mid = (lo + hi) / 2;
    const l = visit(lo, mid, depth + 1), r = visit(mid, hi, depth + 1);
    const left = join === "sorted" ? l : seqs.slice(lo, mid), right = join === "sorted" ? r : seqs.slice(mid, hi);
    const met = new Set<string>();
    if (join === "sorted") {
      let i = 0;
      right.forEach((s, j) => {
        while (i < left.length) { met.add(`${i},${j}`); if (left[i] > s) break; i++; }
      });
    }
    left.forEach((a, i) => right.forEach((b, j) =>
      cells.push({ row: lo + i, col: mid + j, level: depth + 1, wrong: b < a, compared: join === "all" || met.has(`${i},${j}`) })));
    const level = (levels[depth] ??= { joins: 0, size: hi - lo, comparisons: 0 });
    level.joins++;
    level.comparisons += join === "all" ? left.length * right.length : met.size;
    return [...l, ...r].sort((a, b) => a - b);
  };
  visit(0, seqs.length, 0);
  return { cells, levels, rest, comparisons: cells.filter((c) => c.compared).length, wrong: cells.filter((c) => c.wrong).length };
}

/** The most comparisons a sorted join can need for n items, when the halving goes down to single items. */
export const mergeLimit = (n: number): number => (n < 2 ? 0 : mergeLimit(Math.floor(n / 2)) + mergeLimit(Math.ceil(n / 2)) + n - 1);

export interface State { order: Order; splits: number; join: Join; prediction: Prediction | null; revealed: boolean }
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "split"; by: 1 | -1 }
  | { type: "join"; join: Join }
  | { type: "order"; order: Order }
  | { type: "reset" };

export const init = (): State => ({ order: "mixed", splits: 0, join: "all", prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "split": {
      const splits = Math.min(MAX_SPLITS, Math.max(0, s.splits + a.by));
      return { ...s, splits, revealed: s.revealed || splits > 0 };
    }
    case "join": return s.revealed ? { ...s, join: a.join } : s;
    case "order": return { ...s, order: a.order };
    case "reset": return init();
  }
}

export const run = (s: State) => count(ARRIVALS[s.order], s.splits, s.join);

export function summary(s: State): string {
  const now = run(s), times = s.splits === 1 ? "once" : `${s.splits} times`;
  if (!s.splits) return `Without a split, all ${PAIRS} pairs are compared, and ${now.wrong} of them are wrong.`;
  if (s.join === "all") return `You split ${times} and still made ${now.comparisons} comparisons. Splitting puts the ${PAIRS} pairs into blocks, and every block is compared in full. Now let the halves come back sorted.`;
  return `You split ${times} and found the same ${now.wrong} wrong pairs with ${now.comparisons} comparisons in place of ${PAIRS}. The saving is in the joins. Two sorted halves need one walk along the edge, and everything beyond the edge is counted without a look.`;
}
