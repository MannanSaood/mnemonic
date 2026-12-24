// One join, three algorithms: match the lines of a bank file to 1,000,000 payments.
//
// After this, the reader can answer: why does the same query, with the same result, need a million
// steps one day and a hundred billion the next? (The join method was chosen for the number of rows
// that was expected. Each method is the cheapest for some number of rows, and the row count that
// really arrives decides what the choice costs.)
//
// The unit is a step: reading one row, or one comparison in a search or a sort.
//   nested loop, no index:   for every line, read every payment
//   nested loop, index:      for every line, search the index: 20 comparisons in 1,000,000 entries
//   hash join:               read the smaller side into a hash table, then the other side once.
//                            If the smaller side does not fit in memory, both sides are written to
//                            disk and read again, so each row counts three times
//   merge join:              read both sides once, in reference order. A side that is not in order
//                            is sorted first. The index on payments delivers them in order
// Real engines weigh random and sequential reads differently, so their switch points are elsewhere.
// `trace` runs the three algorithms on tiny tables, and the tests check that its steps match `cost`.

export const PAYMENTS = 1_000_000;
/** Rows a hash table can hold before it has to use the disk. */
export const MEMORY = 250_000;
export const SIZES = [1, 10, 100, 1_000, 10_000, 100_000, 1_000_000];

export type Join = "loop" | "hash" | "merge";
export const JOINS: Join[] = ["loop", "hash", "merge"];
export const NAME: Record<Join, string> = { loop: "Nested loop", hash: "Hash join", merge: "Merge join" };
export interface Setup { index: boolean; sorted: boolean }

const log2 = (n: number) => Math.ceil(Math.log2(n));
export const spills = (lines: number, payments = PAYMENTS) => Math.min(lines, payments) > MEMORY;

export function cost(join: Join, lines: number, s: Setup, payments = PAYMENTS): number {
  switch (join) {
    case "loop": return lines + lines * (s.index ? log2(payments) : payments);
    case "hash": return (lines + payments) * (spills(lines, payments) ? 3 : 1);
    case "merge": return (s.sorted ? 0 : lines * log2(lines)) + (s.index ? 0 : payments * log2(payments)) + lines + payments;
  }
}
/** The cheapest join for a number of lines. On a tie the earlier one in JOINS wins. */
export const choose = (lines: number, s: Setup): Join => JOINS.reduce((a, b) => (cost(b, lines, s) < cost(a, lines, s) ? b : a));

export type Guess = "ten" | "thousand" | "huge";
export interface Run { join: Join; expected: number; actual: number; steps: number; best: Join; bestSteps: number }
export interface State extends Setup {
  /** Positions in SIZES. */
  expected: number;
  actual: number;
  last: Run | null;
  worst: Run | null;
  guess: Guess | null;
  revealed: boolean;
  small: Join;
  at: number;
}
export const init = (): State => ({
  index: false, sorted: false, expected: 0, actual: 5, last: null, worst: null, guess: null, revealed: false, small: "loop", at: 0,
});
export const times = (r: Run) => r.steps / r.bestSteps;

export function execute(s: State): Run {
  const expected = SIZES[s.expected], actual = SIZES[s.actual], join = choose(expected, s), best = choose(actual, s);
  return { join, expected, actual, steps: cost(join, actual, s), best, bestSteps: cost(best, actual, s) };
}

export type Action =
  | { type: "guess"; guess: Guess } | { type: "expected"; i: number } | { type: "actual"; i: number }
  | { type: "index"; on: boolean } | { type: "sorted"; on: boolean } | { type: "run" }
  | { type: "small"; join: Join } | { type: "next" } | { type: "end" } | { type: "reset" };

const clamp = (i: number) => Math.max(0, Math.min(SIZES.length - 1, i));
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    // a changed input makes the last run stale
    case "expected": return { ...s, expected: clamp(a.i), last: null };
    case "actual": return { ...s, actual: clamp(a.i), last: null };
    case "index": return { ...s, index: a.on, last: null };
    case "sorted": return { ...s, sorted: a.on, last: null };
    case "run": {
      const last = execute(s);
      return { ...s, last, worst: !s.worst || times(last) > times(s.worst) ? last : s.worst, revealed: true };
    }
    case "small": return { ...s, small: a.join, at: 0 };
    case "next": return { ...s, at: Math.min(s.at + 1, TRACES[s.small].length) };
    case "end": return { ...s, at: TRACES[s.small].length };
    case "reset": return init();
  }
}

// ---- the small version, run row by row ----
export const FILE = ["R7", "R2", "R8", "R5"];
export const PAID = ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"];
export interface Touch { line: string | null; payment: string | null; text: string; match?: string }

export function trace(join: Join, file: string[], paid: string[]): Touch[] {
  const out: Touch[] = [];
  if (join === "loop") {
    for (const line of file) {
      out.push({ line, payment: null, text: `Take line ${line}.` });
      for (const payment of paid) out.push(line === payment
        ? { line, payment, match: line, text: `Payment ${payment} matches. A database reads on unless it knows references are unique.` }
        : { line, payment, text: `Compare with payment ${payment}.` });
    }
  } else if (join === "hash") {
    const table = new Set<string>();
    for (const line of file) { table.add(line); out.push({ line, payment: null, text: `Put line ${line} into the hash table.` }); }
    for (const payment of paid) out.push(table.has(payment)
      ? { line: payment, payment, match: payment, text: `Read payment ${payment}, look it up in the table: match.` }
      : { line: null, payment, text: `Read payment ${payment}, look it up in the table: nothing.` });
  } else {
    // both inputs in order: move forward on the side that is behind
    const lines = [...file].sort();
    let i = 0, j = 0;
    out.push({ line: lines[0], payment: null, text: `The file is sorted now. Take its first line, ${lines[0]}.` });
    while (i < lines.length && j < paid.length) {
      const line = lines[i], payment = paid[j];
      if (payment < line) { out.push({ line, payment, text: `Payment ${payment} comes before ${line}: move on in payments.` }); j++; }
      else if (payment === line) { out.push({ line, payment, match: line, text: `Payment ${payment} matches line ${line}.` }); i++; j++; if (i < lines.length) out.push({ line: lines[i], payment: null, text: `Take the next line, ${lines[i]}.` }); }
      else { i++; if (i < lines.length) out.push({ line: lines[i], payment: null, text: `Payment ${payment} is past ${line}. Take the next line, ${lines[i]}.` }); }
    }
  }
  return out;
}
export const TRACES: Record<Join, Touch[]> = { loop: trace("loop", FILE, PAID), hash: trace("hash", FILE, PAID), merge: trace("merge", FILE, PAID) };

const n = (x: number) => x.toLocaleString("en-US");
/** 1.9 times, 12 times, 90,909 times */
export const factor = (x: number) => (x < 10 ? x.toFixed(1).replace(/\.0$/, "") : n(Math.round(x)));
const rows = (x: number) => `${n(x)} line${x === 1 ? "" : "s"}`;
export function summary(s: State): string | null {
  const r = s.last;
  if (!r) return null;
  const head = `You planned for ${rows(r.expected)} and got ${rows(r.actual)}. The ${NAME[r.join].toLowerCase()} took ${n(r.steps)} steps`;
  const now = r.steps === r.bestSteps ? `${head}, and no other join needs fewer.` : `${head}. A ${NAME[r.best].toLowerCase()} needs ${n(r.bestSteps)}, so the wrong number cost you ${factor(times(r))} times the work.`;
  const w = s.worst!;
  return times(w) > Math.max(2, times(r)) ? `${now} Your worst run so far was ${factor(times(w))} times too expensive.` : now;
}
