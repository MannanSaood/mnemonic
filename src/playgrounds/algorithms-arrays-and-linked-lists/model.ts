// One insert, two layouts: a retry schedule kept as an array and as a linked list.
//
// After this, the reader can answer: why does the list, whose insert is two pointer writes,
// finish long after an array that has to shift half its entries, and what has to change
// before the list wins?
//
// Both structures hold the same retries in due-time order. The reader picks where a new retry
// belongs. The model counts what each must do (entries examined, entries shifted, pointers
// written) and prices the cache lines touched:
//   - structure larger than the 512 KiB cache: 100 ns for a line at an unpredictable address,
//     8 ns for the next line of a sequential run, which the prefetcher streams in;
//   - structure that fits in the cache: 4 ns and 2 ns.
// An array entry is 16 bytes (due time, id) or 1 KiB (the payload stored inline). A list node adds two
// 8-byte pointers. Left out: allocating the node, the TLB, and memory-level parallelism.
// Plain state + a pure step function, so it can be tested without a browser.

export const LINE = 64;
export const CACHE = 512 * 1024;
export const NS = { far: 100, stream: 8, near: 4, nearStream: 2 } as const;
export const SIZES = [1_000, 10_000, 50_000, 500_000] as const;
export const START_N = 50_000;
/** The memory picture always shows this many retries; larger schedules use the same proportions. */
export const SHOWN = 24;
export const SLOTS = 48;

export type Find = "scan" | "best" | "held";
export type Layout = "scattered" | "inorder";
export type Payload = "small" | "inline";
export type Prediction = "list" | "same" | "array";

export interface Config { n: number; at: number; find: Find; layout: Layout; payload: Payload }

export interface Side {
  /** Entries or nodes read while looking for the position. */
  looked: number;
  /** Entries shifted (array) or pointers written (list). */
  changed: number;
  findNs: number;
  changeNs: number;
  ns: number;
  bytes: number;
  cached: boolean;
}

export interface Result { array: Side; list: Side; ratio: number; winner: "array" | "list" | "tie" }

const ENTRY: Record<Payload, number> = { small: 16, inline: 1024 };
export const POINTERS = 16; // prev and next

/** How many retries come before the new one. `at` is the gap clicked in the picture, 0..SHOWN. */
export const before = (c: Config) => Math.round((c.n * c.at) / SHOWN);

export function arrayCost(c: Config): Side {
  const e = ENTRY[c.payload], bytes = c.n * e, cached = bytes <= CACHE;
  const jump = cached ? NS.near : NS.far, stream = cached ? NS.nearStream : NS.stream;
  const i = before(c), tail = c.n - i;
  let looked = 0, findNs = 0;
  if (c.find === "scan") {
    looked = i;
    // Small entries stream in line by line. Inline payloads put each due time 16 lines apart.
    findNs = c.payload === "small" ? Math.ceil((i * e) / LINE) * stream : i * jump;
  } else if (c.find === "best") {
    looked = Math.ceil(Math.log2(c.n + 1));
    findNs = looked * jump;
  }
  const changeNs = Math.ceil((tail * e) / LINE) * stream + jump;
  return { looked, changed: tail, findNs, changeNs, ns: findNs + changeNs, bytes, cached };
}

export function listCost(c: Config): Side {
  const node = ENTRY[c.payload] + POINTERS, bytes = c.n * node, cached = bytes <= CACHE;
  const jump = cached ? NS.near : NS.far, stream = cached ? NS.nearStream : NS.stream;
  // A list has no middle to jump to, so "best" is still a walk from the head.
  const looked = c.find === "held" ? 0 : before(c);
  const findNs = c.layout === "inorder" && c.payload === "small"
    ? Math.ceil((looked * node) / LINE) * stream
    : looked * jump;
  // The new node and the neighbour whose prev pointer changes; the other neighbour is in hand.
  const changeNs = 2 * jump;
  return { looked, changed: 4, findNs, changeNs, ns: findNs + changeNs, bytes, cached };
}

export function compare(c: Config): Result {
  const array = arrayCost(c), list = listCost(c);
  const ratio = Math.max(array.ns, list.ns) / Math.min(array.ns, list.ns);
  return { array, list, ratio, winner: ratio < 1.2 ? "tie" : array.ns < list.ns ? "array" : "list" };
}

/** Where list node k lives in the 48-slot heap picture. Fixed shuffle, two nodes to a line. */
export const SCATTER: number[] = (() => {
  const s = Array.from({ length: SLOTS }, (_, i) => i);
  let x = 77;
  for (let i = s.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const j = x % (i + 1);
    [s[i], s[j]] = [s[j], s[i]];
  }
  return s.slice(0, SHOWN);
})();
export const slotOf = (k: number, l: Layout) => (l === "scattered" ? SCATTER[k] : k);

/** Cache lines the walk loads in the picture, counting a line again each time the walk returns to it. */
export function lineLoads(at: number, l: Layout): number {
  let loads = 0, prev = -1;
  for (let k = 0; k < at; k++) {
    const line = slotOf(k, l) >> 1;
    if (line !== prev) loads++;
    prev = line;
  }
  return loads;
}

export interface State extends Config {
  prediction: Prediction | null;
  ran: boolean;
  done: Record<ChallengeId, boolean>;
}

export type ChallengeId = "held" | "payload" | "layout";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "layout", text: "Close most of the gap without changing how the position is found." },
  { id: "held", text: "Make the list win by a factor of 100 or more." },
  { id: "payload", text: "Make the list win even though it has to walk." },
];

export const init = (): State => ({
  n: START_N, at: SHOWN / 2, find: "scan", layout: "scattered", payload: "small",
  prediction: null, ran: false, done: { held: false, payload: false, layout: false },
});

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "run" }
  | { type: "size"; n: number }
  | { type: "at"; at: number }
  | { type: "find"; find: Find }
  | { type: "layout"; layout: Layout }
  | { type: "payload"; payload: Payload }
  | { type: "reset" };

function judge(s: State): State {
  if (!s.ran) return s;
  const r = compare(s), done = { ...s.done };
  if (r.winner === "list" && r.ratio >= 100) done.held = true;
  if (r.winner === "list" && s.find !== "held" && before(s) > 0) done.payload = true;
  if (s.find === "scan" && s.layout === "inorder" && s.payload === "small" && s.n >= START_N && s.at >= 6 && r.ratio <= 3) done.layout = true;
  return { ...s, done };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return judge({ ...s, ran: true });
    case "size": return (SIZES as readonly number[]).includes(a.n) ? judge({ ...s, n: a.n }) : s;
    case "at": return judge({ ...s, at: Math.max(0, Math.min(SHOWN, Math.round(a.at))) });
    case "find": return judge({ ...s, find: a.find });
    case "layout": return judge({ ...s, layout: a.layout });
    case "payload": return judge({ ...s, payload: a.payload });
    case "reset": return init();
  }
}

export function time(ns: number): string {
  if (ns < 1e3) return `${Math.round(ns)} ns`;
  if (ns < 1e6) return `${ns / 1e3 < 10 ? (ns / 1e3).toFixed(1) : Math.round(ns / 1e3)} µs`;
  return `${ns / 1e6 < 10 ? (ns / 1e6).toFixed(1) : Math.round(ns / 1e6)} ms`;
}
const n0 = (x: number) => x.toLocaleString("en");
const times = (r: number) => (r < 10 ? r.toFixed(1) : n0(Math.round(r)));

/** The closing sentence, from the reader's own settings. */
export function summary(s: State): string {
  const r = compare(s), { array: a, list: l } = r;
  const lead = `Placing one retry in a schedule of ${n0(s.n)}: the array shifted ${n0(a.changed)} entries and took ${time(a.ns)}; the list wrote ${l.changed} pointers and took ${time(l.ns)}.`;
  if (s.find === "held") return r.winner === "list"
    ? `${lead} You already held the node, so the list paid only for the rewiring and won by ${times(r.ratio)}×. That is the case linked lists are for: removing or moving something you have a pointer to.`
    : `${lead} Holding the node leaves the array almost nothing to shift at this position.`;
  if (before(s) === 0) return `${lead} At the front there is nothing to walk, so the array's shift is the whole difference.`;
  if (r.winner === "list") return `${lead} The list walked ${n0(l.looked)} nodes and still won by ${times(r.ratio)}×, because every shifted entry drags its payload along. Keep the payload elsewhere and the array wins again.`;
  if (r.winner === "tie") return `${lead} That is a tie. The rewiring was never the cost; ${Math.round((100 * l.findNs) / l.ns)}% of the list's time was the walk to the spot.`;
  return `${lead} The array was ${times(r.ratio)}× faster. ${Math.round((100 * l.findNs) / l.ns)}% of the list's time went on reaching the spot, ${n0(l.looked)} nodes one pointer at a time. The O(1) insert starts only after that.`;
}
