// Find the line size: read the same 256 balances in different orders on a machine whose
// cache-line size is hidden.
//
// After this, the reader can answer: why does the same set of reads make many more trips to
// memory in one order than in another, and at what step does it stop getting worse?
//
// The table is 256 values of 8 bytes. Every order reads each value exactly once. A step order
// with step s reads 0, s, 2s, ... then 1, 1+s, ... and so on; "shuffled" follows a fixed
// shuffled index. Two cache levels sit in front of RAM, each keeping the most recently used
// lines: L1 holds 256 bytes and L2 holds 512 bytes. Machine A has 64-byte lines (8 values),
// machine B has 128-byte lines (16 values).
// Simplifications: tiny fully associative caches, no prefetcher, one read at a time, and round
// costs of 1, 4 and 100 ns.
// Plain state + a pure step function, so it can be tested without a browser.

export const VALUES = 256;
export const ELEM = 8;
export const L1_BYTES = 256;
export const L2_BYTES = 512;
export const NS = { L1: 1, L2: 4, RAM: 100 } as const;

export type Level = keyof typeof NS;
export type Machine = "A" | "B";
export type Order = "1" | "2" | "4" | "8" | "16" | "shuffled";
export const ORDERS: Order[] = ["1", "2", "4", "8", "16", "shuffled"];
/** Values per cache line, hidden from the reader until they name it. */
export const PER_LINE: Record<Machine, number> = { A: 8, B: 16 };
export type Guess = 4 | 8 | 16;
export const GUESSES: Guess[] = [4, 8, 16];
export type Prediction = "double" | "same" | "fewer";

export interface Counts { L1: number; L2: number; RAM: number }
export interface State {
  machine: Machine;
  order: Order;
  pos: number;
  /** Line numbers, most recently used first. */
  l1: number[];
  l2: number[];
  counts: Counts;
  last: { value: number; level: Level } | null;
  /** Finished runs, per machine and order. */
  runs: Record<Machine, Partial<Record<Order, Counts>>>;
  guess: Record<Machine, Guess | null>;
  prediction: Prediction | null;
}

export type Action =
  | { type: "machine"; value: Machine }
  | { type: "order"; value: Order }
  | { type: "step"; n: number }
  | { type: "run" }
  | { type: "guess"; value: Guess }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

/** A fixed shuffle of 0..255, standing for an index sorted by something else. */
const SHUFFLED: number[] = (() => {
  const a = Array.from({ length: VALUES }, (_, i) => i);
  let seed = 7;
  for (let i = VALUES - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const j = Math.floor((seed / 2147483648) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
})();

/** The value read at each position of an order. */
export function sequence(order: Order): number[] {
  if (order === "shuffled") return SHUFFLED;
  const s = Number(order), out: number[] = [];
  for (let start = 0; start < s; start++) for (let i = start; i < VALUES; i += s) out.push(i);
  return out;
}

export const lineOf = (m: Machine, value: number) => Math.floor(value / PER_LINE[m]);
const lineBytes = (m: Machine) => PER_LINE[m] * ELEM;
const touch = (lines: number[], line: number, cap: number) => [line, ...lines.filter((l) => l !== line)].slice(0, cap);

function read(st: State, value: number): State {
  const line = lineOf(st.machine, value);
  const level: Level = st.l1.includes(line) ? "L1" : st.l2.includes(line) ? "L2" : "RAM";
  return {
    ...st,
    pos: st.pos + 1,
    l1: touch(st.l1, line, L1_BYTES / lineBytes(st.machine)),
    l2: touch(st.l2, line, L2_BYTES / lineBytes(st.machine)),
    counts: { ...st.counts, [level]: st.counts[level] + 1 },
    last: { value, level },
  };
}

const zero = (): Counts => ({ L1: 0, L2: 0, RAM: 0 });
const cold = (st: State): State => ({ ...st, pos: 0, l1: [], l2: [], counts: zero(), last: null });

export const init = (): State => ({
  machine: "A", order: "1", pos: 0, l1: [], l2: [], counts: zero(), last: null,
  runs: { A: {}, B: {} }, guess: { A: null, B: null }, prediction: null,
});

export const time = (c: Counts) => c.L1 * NS.L1 + c.L2 * NS.L2 + c.RAM * NS.RAM;

function advance(st: State, n: number): State {
  const seq = sequence(st.order);
  let s = st.pos >= VALUES ? cold(st) : st;
  for (let i = 0; i < n && s.pos < VALUES; i++) s = read(s, seq[s.pos]);
  if (s.pos < VALUES) return s;
  return { ...s, runs: { ...s.runs, [s.machine]: { ...s.runs[s.machine], [s.order]: s.counts } } };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "machine": return cold({ ...st, machine: a.value });
    case "order": return cold({ ...st, order: a.value });
    case "step": return advance(st, a.n);
    case "run": return advance(st, VALUES);
    case "guess": return { ...st, guess: { ...st.guess, [st.machine]: a.value } };
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

/** The reader has named the right line size for the current machine. */
export const solved = (st: State) => st.guess[st.machine] === PER_LINE[st.machine];

/** Best and worst finished runs on the current machine, once they differ. */
export function compare(st: State): { best: Order; worst: Order; a: Counts; b: Counts } | null {
  const done = ORDERS.filter((o) => st.runs[st.machine][o]);
  if (done.length < 2) return null;
  const c = (o: Order) => st.runs[st.machine][o]!;
  const best = done.reduce((x, y) => (c(y).RAM < c(x).RAM ? y : x));
  const worst = done.reduce((x, y) => (c(y).RAM > c(x).RAM ? y : x));
  return c(best).RAM < c(worst).RAM ? { best, worst, a: c(best), b: c(worst) } : null;
}
