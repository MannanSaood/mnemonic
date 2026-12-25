// Keep it shallow: feed a search tree keys that arrive in order, then lift nodes until it is flat.
//
// After this, the reader can answer: why does sorted input ruin a plain search tree, what does a
// rotation change and what does it leave alone, and how much repair does a balanced tree need?
//
// The tree is a real binary search tree. The reader's repair is one rotation: a node goes above its
// parent. With automatic repair on, the same keys go through AVL insertion, which uses the same
// rotation. The view puts each key in its own column, so a rotation only ever moves nodes up or down.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Tree { readonly k: number; readonly l: Tree | null; readonly r: Tree | null; readonly h: number }
type T = Tree | null;
export const levels = (t: T) => (t ? t.h : 0);
const node = (k: number, l: T, r: T): Tree => ({ k, l, r, h: 1 + Math.max(levels(l), levels(r)) });
export const inOrder = (t: T): number[] => (t ? [...inOrder(t.l), t.k, ...inOrder(t.r)] : []);
/** The keys compared on the way to k. */
export function path(t: T, k: number): number[] {
  const seen: number[] = [];
  while (t) { seen.push(t.k); if (k === t.k) break; t = k < t.k ? t.l : t.r; }
  return seen;
}
export const total = (t: T, depth = 1): number => (t ? depth + total(t.l, depth + 1) + total(t.r, depth + 1) : 0);

const liftLeft = (t: Tree): Tree => { const up = t.l!; return node(up.k, up.l, node(t.k, up.r, t.r)); };
const liftRight = (t: Tree): Tree => { const up = t.r!; return node(up.k, node(t.k, t.l, up.l), up.r); };

/** Rotate k above its parent. The tree comes back unchanged when k is the root or is missing. */
export function lift(t: T, k: number): T {
  if (!t || t.k === k) return t;
  if (k < t.k) return t.l?.k === k ? liftLeft(t) : node(t.k, lift(t.l, k), t.r);
  return t.r?.k === k ? liftRight(t) : node(t.k, t.l, lift(t.r, k));
}

/** Insert k. With `lifted`, repair on the way back up as an AVL tree does, and note each node that was lifted. */
export function insert(t: T, k: number, lifted?: number[]): Tree {
  if (!t) return node(k, null, null);
  if (k === t.k) return t;
  const n = k < t.k ? node(t.k, insert(t.l, k, lifted), t.r) : node(t.k, t.l, insert(t.r, k, lifted));
  if (!lifted) return n;
  const lean = levels(n.l) - levels(n.r);
  const up = (x: Tree, left: boolean) => { lifted.push(left ? x.l!.k : x.r!.k); return left ? liftLeft(x) : liftRight(x); };
  if (lean > 1) return up(levels(n.l!.l) < levels(n.l!.r) ? node(n.k, up(n.l!, false), n.r) : n, true);
  if (lean < -1) return up(levels(n.r!.r) < levels(n.r!.l) ? node(n.k, n.l, up(n.r!, true)) : n, false);
  return n;
}

export const MAX = 15, SOME = 7;
export type Order = "sorted" | "mixed";
export const ORDERS: Record<Order, readonly number[]> = {
  sorted: Array.from({ length: MAX }, (_, i) => i + 1),
  mixed: [7, 13, 12, 6, 15, 5, 4, 2, 10, 8, 14, 11, 9, 3, 1],
};
export type Prediction = "same" | "swap" | "resort";
export interface State {
  order: Order;
  auto: boolean;
  tree: T;
  count: number; // keys inserted so far, in the chosen order
  turns: number; // rotations so far
  most: number; // the most rotations one insert needed, with automatic repair
  peak: number; // levels just before the first rotation by hand
  mark: number[]; // nodes to highlight: the last lookup or the last lifted nodes
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
const empty = () => ({ tree: null as T, count: 0, turns: 0, most: 0, peak: 0, mark: [] as number[] });
export const init = (): State => ({ order: "sorted", auto: false, ...empty(), note: "The tree is empty. Keys will arrive in order, as timestamps do.", prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "fill"; to: number } // insert keys until there are `to` of them
  | { type: "lift"; k: number }
  | { type: "find" } // look up the newest key
  | { type: "order"; order: Order }
  | { type: "auto"; on: boolean } // start again with the same number of keys
  | { type: "restart" }
  | { type: "reset" };

const lv = (n: number) => `${n} ${n === 1 ? "level" : "levels"}`;
const turnsText = (n: number) => `${n} ${n === 1 ? "rotation" : "rotations"}`;

function fill(s: State, to: number): State {
  const next = ORDERS[s.order].slice(s.count, to);
  if (!next.length) return s;
  let { tree, turns, most } = s, last: number[] = [];
  for (const k of next) {
    last = [];
    tree = insert(tree, k, s.auto ? last : undefined);
    turns += last.length;
    most = Math.max(most, last.length);
  }
  const keys = next.length === 1 ? `Key ${next[0]} went in.` : `${next.length} keys went in.`;
  const repair = s.auto ? (next.length === 1 ? (last.length ? ` Repair lifted ${last.join(", then ")}.` : " Nothing to repair.") : ` Repair used ${turnsText(turns - s.turns)}.`) : "";
  return { ...s, tree, turns, most, count: s.count + next.length, mark: next.length === 1 ? (last.length ? last : [next[0]]) : [], revealed: s.revealed || turns > s.turns, note: `${keys}${repair} The tree has ${lv(levels(tree))}.` };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "fill": return fill(s, Math.min(a.to, MAX));
    case "lift": {
      if (s.auto || !s.tree || !inOrder(s.tree).includes(a.k)) return s;
      const way = path(s.tree, a.k), parent = way.at(-2);
      if (parent === undefined) return { ...s, mark: [a.k], note: `${a.k} is the root already. Press a node below it.` };
      const tree = lift(s.tree, a.k), was = s.tree.h, now = levels(tree);
      return {
        ...s, tree, turns: s.turns + 1, peak: s.turns ? s.peak : was, mark: [a.k], revealed: true,
        note: `${a.k} went above ${parent}. ${now === was ? `Still ${lv(now)}` : `${was} levels became ${now}`}, and the keys read in the same order. Press ${parent} to undo it.`,
      };
    }
    case "find": {
      if (!s.tree) return s;
      const k = ORDERS[s.order][s.count - 1], way = path(s.tree, k);
      return { ...s, mark: way, note: `Found ${k}, the newest key, after ${way.length} ${way.length === 1 ? "comparison" : "comparisons"}: ${way.join(", ")}.` };
    }
    case "order": return a.order === s.order ? s : { ...s, order: a.order, ...empty(), note: a.order === "sorted" ? "Keys will arrive in order." : "The same 15 keys will arrive in a mixed order." };
    case "auto": {
      if (a.on === s.auto) return s;
      const t = fill({ ...s, auto: a.on, ...empty() }, s.count);
      return s.count ? { ...t, note: `The same ${s.count} keys again, ${a.on ? "with" : "without"} repair. ${t.note}` } : { ...t, note: a.on ? "Each insert will now repair the tree on its way back up." : "Inserts will only add a leaf." };
    }
    case "restart": return { ...s, ...empty(), note: "The tree is empty again." };
    case "reset": return init();
  }
}

/** Average comparisons per lookup when n keys went in: in order and unrepaired, mixed and unrepaired, in order and repaired. */
export function atScale(n: number) {
  let auto: T = null, plain: T = null, seed = 11;
  const mixed = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = n - 1; i > 0; i--) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const j = Math.floor((seed / 2 ** 32) * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]]; }
  for (let k = 1; k <= n; k++) auto = insert(auto, k, []);
  for (const k of mixed) plain = insert(plain, k);
  return { chain: (n + 1) / 2, mixed: total(plain) / n, auto: total(auto) / n };
}

/** The most levels an AVL tree with n keys can have. The sparsest one with h levels holds sparse(h - 1) + sparse(h - 2) + 1 keys. */
export function limit(n: number): number {
  let h = 0, now = 0, next = 1;
  while (next <= n) { [now, next] = [next, now + next + 1]; h++; }
  return h;
}

/** The closing sentence, from the reader's own tree. */
export function summary(s: State): string {
  if (!s.tree || !s.turns) return "";
  const n = s.count, now = levels(s.tree), order = s.order === "sorted" ? "in order" : "in mixed order";
  const flat = Math.ceil(Math.log2(n + 1));
  if (s.auto) return `${n} keys arrived ${order}, and the tree has ${lv(now)}. Repair took ${turnsText(s.turns)}, at most ${s.most} for one insert. ${s.order === "sorted" ? `Without it, the same keys make ${lv(n)}.` : `Whatever the order of arrival, repair never lets ${n} keys go beyond ${lv(limit(n))}.`}`;
  return `${n} keys arrived ${order}. Your ${turnsText(s.turns)} took the tree from ${lv(s.peak)} to ${now}, and never changed the order of the keys. ${now > flat ? `${lv(flat)} ${flat === 1 ? "is" : "are"} possible.` : "No tree with this many keys has fewer levels."}`;
}
