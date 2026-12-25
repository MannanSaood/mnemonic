// What are you counting: serve sixteen lookups from a table on disk with as few page reads as you can.
//
// After this, the reader can answer: why can an algorithm with more steps be ten times faster, and
// how do I find out which cost to count?
//
// The table has 64 rows in 8 pages, and memory holds the two pages used last. Every lookup costs one
// step in any order. The page reads depend on the order. Then the same two orders are priced for a
// million lookups on three kinds of storage, with round numbers for the cost of a step and of a read.
// Plain state + a pure step function, so it can be tested without a browser.

export const PER_PAGE = 8, PAGES = 8, FRAMES = 2;
export const WANTED: readonly number[] = [13, 41, 2, 58, 15, 33, 60, 9, 46, 5, 38, 57, 11, 42, 0, 35];
export const pageOf = (row: number) => Math.floor(row / PER_PAGE);
export type Store = "memory" | "ssd" | "network";
export const READ_NS: Record<Store, number> = { memory: 100, ssd: 100_000, network: 1_000_000 }; // assumed for the exercise
export const COMPARE_NS = 10; // assumed cost of one comparison while sorting
export const BIG = { lookups: 1_000_000, pages: 100_000 } as const; // 100 rows per page, 10 million rows
export type Prediction = "sort" | "same" | "arrival";

export interface State { served: number[]; store: Store; priced: boolean; prediction: Prediction | null } // served: positions in WANTED
export const init = (): State => ({ served: [], store: "ssd", priced: false, prediction: null });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "serve"; i: number }
  | { type: "arrival" }
  | { type: "sorted" }
  | { type: "clear" }
  | { type: "store"; store: Store }
  | { type: "reset" };

export const ARRIVAL = WANTED.map((_, i) => i);
export const SORTED = [...ARRIVAL].sort((a, b) => WANTED[a] - WANTED[b]);

/** Serve lookups in this order. Memory keeps the pages used last. */
export function read(order: readonly number[]): { reads: number; frames: number[]; missed: boolean[] } {
  let frames: number[] = [], reads = 0;
  const missed = order.map((i) => {
    const page = pageOf(WANTED[i]), miss = !frames.includes(page);
    if (miss) reads++;
    frames = [page, ...frames.filter((p) => p !== page)].slice(0, FRAMES);
    return miss;
  });
  return { reads, frames, missed };
}
export const ARRIVAL_READS = read(ARRIVAL).reads;
export const FEWEST = new Set(WANTED.map(pageOf)).size;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.priced ? s : { ...s, prediction: a.value };
    case "serve": return s.served.includes(a.i) || !(a.i in WANTED) ? s : { ...s, served: [...s.served, a.i] };
    case "arrival": return { ...s, served: [...ARRIVAL] };
    case "sorted": return { ...s, served: [...SORTED] };
    case "clear": return { ...s, served: [] };
    case "store": return { ...s, store: a.store, priced: true };
    case "reset": return init();
  }
}

export interface Price { compares: number; reads: number; ns: number }
/** One million lookups, each on a random row. */
export function price(way: "arrival" | "sorted", store: Store): Price {
  const compares = way === "sorted" ? Math.round(BIG.lookups * Math.log2(BIG.lookups)) : 0;
  const reads = way === "sorted" ? BIG.pages : BIG.lookups;
  return { compares, reads, ns: compares * COMPARE_NS + reads * READ_NS[store] };
}
export const num = (n: number) => Math.round(n).toLocaleString("en");
export function time(ns: number): string {
  const s = ns / 1e9;
  return s < 1 ? `${s.toFixed(2)} s` : s < 120 ? `${s.toFixed(s < 20 ? 1 : 0)} s` : `${(s / 60).toFixed(1)} min`;
}
export const done = (s: State) => s.served.length === WANTED.length;

export function summary(s: State): string {
  if (!done(s)) return "";
  const mine = read(s.served).reads;
  const first = `You served 16 lookups with ${mine} page reads. In order of arrival it takes ${ARRIVAL_READS}, and ${FEWEST} is the fewest possible.`;
  if (!s.priced) return `${first} Now choose where the table is and price a million lookups.`;
  const a = price("arrival", s.store), b = price("sorted", s.store);
  return `${first} For a million lookups, sorting adds ${num(b.compares)} comparisons and saves ${num(a.reads - b.reads)} reads. ${b.ns < a.ns
    ? `Here that is ${time(b.ns)} against ${time(a.ns)}. The version with more steps wins, because the steps are not what you pay for.`
    : `Here a read is cheap, and sorting costs more than it saves, ${time(b.ns)} against ${time(a.ns)}. Same algorithms, other prices, other winner.`}`;
}
