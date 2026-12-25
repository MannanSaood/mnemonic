// An order store on three nodes. The reader adds nodes under two kinds of placement, and then
// searches by a column that is not the partition key, with two kinds of index.
//
// After this, the reader can answer: what moves when a node is added, and who has to work when I
// search by another column? (hash % nodes moves most orders; fixed partitions move as whole
// blocks. A local index asks every partition for each search; a global one adds partitions to
// each write. The number of partitions decides how smooth the first and how wide the second is.)
//
// 1,200 orders, 400 customers with 3 orders each. The hash is FNV-1a with a final mix. Under
// "mod" the partition of a key is its node, so there are as many partitions as nodes. Pure state + step.

export const ORDERS = 1200, CUSTOMERS = 400, START_NODES = 3, MAX_NODES = 8;
export const PARTS = [6, 12, 24] as const;
export type Parts = (typeof PARTS)[number];
export type Place = "mod" | "fixed";
export type Index = "local" | "global";
export type Op = "search" | "save" | "email";

export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const order = (i: number) => `order-${i}`;
const email = (c: number) => `customer-${c}@example.com`;
const HASHES = Array.from({ length: ORDERS }, (_, i) => hash(order(i)));

export interface Move { nodes: number; orders: number; toNew: number; parts: number[] }
export interface Asked { op: Op; index: Index; place: Place; rows: number[]; entries: number[]; total: number; of: number }
export type Goal = "most" | "blocks" | "wide" | "three" | "empty";
export interface State {
  place: Place; index: Index; parts: Parts; nodes: number;
  assign: number[];            // for "fixed": the node of each partition
  moved: Move | null;          // the last node that was added
  best: Partial<Record<Place, { percent: number; nodes: number }>>; // the first node added under each placement
  asked: Asked | null; seen: Partial<Record<`${Index}:${Op}`, number>>;
  turn: number; searches: number; done: Goal[];
}
export type Action =
  | { type: "add" } | { type: "reset" } | { type: "nodes" }
  | { type: "place"; place: Place } | { type: "parts"; parts: Parts } | { type: "index"; index: Index }
  | { type: "do"; op: Op } | { type: "searches"; n: number };

const even = (parts: number) => Array.from({ length: parts }, (_, p) => p % START_NODES);
export function init(): State {
  return { place: "mod", index: "local", parts: 12, nodes: START_NODES, assign: even(12), moved: null, best: {}, asked: null, seen: {}, turn: 0, searches: 20, done: [] };
}

export const partCount = (s: State) => (s.place === "mod" ? s.nodes : s.parts);
export const partOf = (s: State, key: string) => hash(key) % partCount(s);
export const nodeOfPart = (s: State, p: number) => (s.place === "mod" ? p : s.assign[p]);

/** Orders in each partition. */
export function sizes(s: State): number[] {
  const out = Array<number>(partCount(s)).fill(0);
  for (const h of HASHES) out[h % out.length]++;
  return out;
}

/** Whole partitions for the new node, always from the fullest one. */
export function planAdd(assign: number[], node: number): number[] {
  const place = [...assign], count = Array<number>(node + 1).fill(0), took: number[] = [];
  for (const n of place) count[n]++;
  while (count[node] < Math.floor(place.length / (node + 1))) {
    const from = count.indexOf(Math.max(...count));
    const p = place.lastIndexOf(from);
    place[p] = node; count[from]--; count[node]++; took.push(p);
  }
  return took;
}

function add(s: State): State {
  if (s.nodes >= MAX_NODES) return s;
  const nodes = s.nodes + 1;
  let moved: Move, assign = s.assign;
  if (s.place === "mod") {
    const gone = HASHES.filter((h) => h % s.nodes !== h % nodes);
    moved = { nodes, orders: gone.length, toNew: gone.filter((h) => h % nodes === nodes - 1).length, parts: [] };
  } else {
    const parts = planAdd(s.assign, nodes - 1), size = sizes(s);
    const orders = parts.reduce((t, p) => t + size[p], 0);
    assign = s.assign.map((n, p) => (parts.includes(p) ? nodes - 1 : n));
    moved = { nodes, orders, toNew: orders, parts };
  }
  const t: State = { ...s, nodes, assign, moved, asked: null };
  const best = s.best[s.place] ? s.best : { ...s.best, [s.place]: { percent: percent(moved.orders), nodes } };
  const goals: Goal[] = [];
  if (s.place === "mod" && moved.orders > ORDERS / 2) goals.push("most");
  if (s.place === "fixed" && moved.parts.length > 0) goals.push("blocks");
  if (s.place === "fixed" && moved.parts.length === 0) goals.push("empty");
  return got({ ...t, best }, goals);
}
export const percent = (orders: number) => Math.round((100 * orders) / ORDERS);

const got = (s: State, goals: Goal[]): State => {
  const done = new Set([...s.done, ...goals]);
  return done.size === s.done.length ? s : { ...s, done: [...done] };
};

const distinct = (a: number[]) => [...new Set(a)].sort((x, y) => x - y);

/** The partitions that take part in one operation. */
export function touch(s: State, op: Op, turn: number): Asked {
  const all = Array.from({ length: partCount(s) }, (_, p) => p);
  const c = turn % CUSTOMERS, global = s.index === "global";
  let rows: number[], entries: number[];
  if (op === "search") {
    const mine = [c, c + CUSTOMERS, c + 2 * CUSTOMERS].map((i) => partOf(s, order(i)));
    rows = global ? distinct(mine) : all;
    entries = global ? [partOf(s, email(c))] : [];
  } else {
    const id = op === "save" ? order(ORDERS + turn) : order(c);
    rows = [partOf(s, id)];
    entries = !global ? [] : op === "save" ? [partOf(s, email(c))] : distinct([partOf(s, email(c)), partOf(s, email(c + CUSTOMERS))]);
  }
  return { op, index: s.index, place: s.place, rows, entries, total: distinct([...rows, ...entries]).length, of: all.length };
}

/** Partition visits for 100 saves and `searches` searches by email that match 3 orders. */
export function visits(s: State): Record<Index, number> {
  return { local: 100 + s.searches * partCount(s), global: 200 + s.searches * 4 };
}
/** Searches per 100 saves above which the global index costs fewer visits, or null if it never does. */
export function breakEven(s: State): number | null {
  const gain = partCount(s) - 4;
  return gain <= 0 ? null : 100 / gain;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "add": return add(s);
    case "nodes": return { ...s, nodes: START_NODES, assign: even(s.parts), moved: null, asked: null };
    case "place": return a.place === s.place ? s : { ...s, place: a.place, nodes: START_NODES, assign: even(s.parts), moved: null, asked: null };
    case "parts": return { ...s, parts: a.parts, place: "fixed", nodes: START_NODES, assign: even(a.parts), moved: null, asked: null };
    case "index": return { ...s, index: a.index, asked: null };
    case "searches": return { ...s, searches: Math.max(0, Math.min(100, a.n)) };
    case "do": {
      const asked = touch(s, a.op, s.turn);
      const goals: Goal[] = [];
      if (a.op === "search" && s.index === "local" && asked.total >= 12) goals.push("wide");
      if (a.op === "email" && asked.total === 3) goals.push("three");
      return got({ ...s, asked, moved: null, turn: s.turn + 1, seen: { ...s.seen, [`${s.index}:${a.op}`]: asked.total } }, goals);
    }
    case "reset": return init();
  }
}
