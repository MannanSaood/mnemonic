// Purpose. After this, the reader can answer: "How does news reach every machine without anybody in
// charge, and how do two copies find the few rows that differ without sending all of them?"
// Part 1 spreads one message by random calls and measures the rounds for three cluster sizes.
// Part 2 builds real hash trees over 16,384 rows on two replicas and walks down where they differ.

/* ---------------- part 1: gossip ---------------- */
export const SIZES = [32, 256, 1024] as const;
export type Size = (typeof SIZES)[number];
/** peers each informed machine tells per round */
export const FANOUT = 2;

export interface Spread {
  n: Size;
  /** round in which each machine learned the news, or -1 */
  told: number[];
  round: number;
  sent: number;
  /** machine 0 crashed after passing the news on */
  originDead: boolean;
}
export interface Finished { n: Size; rounds: number; sent: number; lossy: boolean; originDead: boolean }

/* ---------------- part 2: hash trees ---------------- */
export const DEPTH = 12, ROWS = 16_384, ROW_KB = 1, HASH_BYTES = 32;
/** tree sizes to compare, as levels below the root: 16, 256 and 4096 ranges */
export const DEPTHS = [4, 8, 12] as const;

export interface State {
  spread: Spread;
  lossy: boolean;
  seed: number;
  finished: Finished[];
  /** rows that replica B has missed, sorted */
  stale: number[];
  /** how often rows were missed, to vary the random choice */
  misses: number;
  repair: Cost | null;
}
export type Action =
  | { type: "size"; n: Size }
  | { type: "round" }
  | { type: "finish" }
  | { type: "loss" }
  | { type: "crash" }
  | { type: "again" }
  | { type: "miss"; kind: "one" | "scatter" | "block" }
  | { type: "toggle"; range: number }
  | { type: "repair" }
  | { type: "reset" };

/** Repeatable noise in 0..1. */
export function noise(a: number, b: number, c: number, d: number): number {
  let x = 0x811c9dc5;
  for (const v of [a, b, c, d]) { x = Math.imul(x ^ (v + 0x9e3779b9), 0x01000193); x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; }
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
}

const fresh = (n: Size): Spread => ({ n, told: Array.from({ length: n }, (_, i) => (i === 0 ? 0 : -1)), round: 0, sent: 0, originDead: false });
export const informed = (s: Spread) => s.told.filter((t) => t >= 0).length;
export const spreadDone = (s: Spread) => informed(s) === s.n;

/** One round: every informed machine that is alive tells FANOUT random others. */
export function gossip(s: Spread, seed: number, lossy: boolean): Spread {
  const round = s.round + 1, told = [...s.told];
  let sent = 0;
  for (let i = 0; i < s.n; i++) {
    if (s.told[i] < 0 || (i === 0 && s.originDead)) continue;
    for (let k = 0; k < FANOUT; k++) {
      const other = Math.floor(noise(seed, round, i, k) * (s.n - 1));
      const peer = other >= i ? other + 1 : other; // never itself
      sent++;
      if (lossy && noise(seed + 501, round, i, k) < 0.5) continue;
      if (told[peer] < 0) told[peer] = round;
    }
  }
  return { ...s, told, round, sent: s.sent + sent };
}

/** Rounds for a single machine that tells everybody itself, at the same speed. */
export const oneByOne = (n: number) => Math.ceil((n - 1) / FANOUT);

const mix = (a: number, b: number) => Math.floor(noise(a, b, 7, 11) * 2 ** 32);
/** A hash tree in heap order: node 1 is the root, node i has children 2i and 2i + 1. */
export function tree(changed: ReadonlySet<number>, version: number): Uint32Array {
  const leaves = 2 ** DEPTH, per = ROWS / leaves, t = new Uint32Array(2 * leaves);
  for (let l = 0; l < leaves; l++) {
    let h = 17;
    for (let r = l * per; r < (l + 1) * per; r++) h = mix(h, r * 4 + (changed.has(r) ? version : 1));
    t[leaves + l] = h;
  }
  for (let i = leaves - 1; i >= 1; i--) t[i] = mix(t[2 * i], t[2 * i + 1]);
  return t;
}
const NONE: ReadonlySet<number> = new Set();
let old: Uint32Array | null = null;
/** Replica A has version 2 of the missed rows. Replica B still has version 1 of everything. */
export function trees(stale: number[]): { a: Uint32Array; b: Uint32Array } {
  old ??= tree(NONE, 1);
  return { a: stale.length ? tree(new Set(stale), 2) : old, b: old };
}

export interface Cost { ranges: number; hashes: number; rows: number; hashKB: number; rowKB: number; stale: number }
/** Walk down from the root. Compare a node only when its parent differed. Stop at `depth`. */
export function compare(a: Uint32Array, b: Uint32Array, depth: number, stale: number): Cost {
  let level = [1], hashes = 0, ranges = 0;
  for (let d = 0; d <= depth; d++) {
    hashes += level.length;
    const differ = level.filter((i) => a[i] !== b[i]);
    if (d === depth) ranges = differ.length;
    level = differ.flatMap((i) => [2 * i, 2 * i + 1]);
  }
  const rows = ranges * (ROWS / 2 ** depth);
  return { ranges, hashes, rows, hashKB: (hashes * HASH_BYTES) / 1024, rowKB: rows * ROW_KB, stale };
}
export const totalKB = (c: Cost) => c.hashKB + c.rowKB;

export const init = (): State => ({ spread: fresh(32), lossy: false, seed: 1, finished: [], stale: [], misses: 0, repair: null });

function record(s: State): State {
  if (!spreadDone(s.spread)) return s;
  const f: Finished = { n: s.spread.n, rounds: s.spread.round, sent: s.spread.sent, lossy: s.lossy, originDead: s.spread.originDead };
  return { ...s, finished: [...s.finished.filter((x) => x.n !== f.n || x.lossy !== f.lossy), f].sort((x, y) => x.n - y.n || Number(x.lossy) - Number(y.lossy)) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "size": return { ...s, spread: fresh(a.n) };
    case "again": return { ...s, spread: fresh(s.spread.n), seed: s.seed + 1 };
    case "loss": return { ...s, lossy: !s.lossy, spread: fresh(s.spread.n) };
    case "crash": return informed(s.spread) < 2 || spreadDone(s.spread) ? s : { ...s, spread: { ...s.spread, originDead: true } };
    case "round": return spreadDone(s.spread) ? s : record({ ...s, spread: gossip(s.spread, s.seed, s.lossy) });
    case "finish": {
      let spread = s.spread;
      if (spreadDone(spread)) return s;
      while (!spreadDone(spread) && spread.round < 200) spread = gossip(spread, s.seed, s.lossy);
      return record({ ...s, spread });
    }
    case "miss": {
      const add: number[] = [], n = s.misses + 1;
      if (a.kind === "block") { const from = Math.floor(noise(n, 3, 0, 0) * (ROWS / 64)) * 64; for (let i = 0; i < 40; i++) add.push(from + i); }
      else for (let i = 0; i < (a.kind === "one" ? 1 : 40); i++) add.push(Math.floor(noise(n, 5, i, 0) * ROWS));
      return { ...s, misses: n, repair: null, stale: [...new Set([...s.stale, ...add])].sort((x, y) => x - y) };
    }
    case "toggle": {
      const per = ROWS / 16, inside = (r: number) => Math.floor(r / per) === a.range;
      const stale = s.stale.some(inside) ? s.stale.filter((r) => !inside(r)) : [...s.stale, a.range * per + Math.floor(noise(a.range, 9, 0, 0) * per)];
      return { ...s, repair: null, stale: stale.sort((x, y) => x - y) };
    }
    case "repair": {
      if (!s.stale.length) return s;
      const t = trees(s.stale);
      return { ...s, repair: compare(t.a, t.b, DEPTH, s.stale.length), stale: [] };
    }
  }
}
