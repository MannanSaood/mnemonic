// Go maps: per-tenant counters live in a small Swiss-table map. The reader holds the address of one
// entry and inserts until the map grows, ranges over it, and interleaves two writers by hand.
//
// After this, the reader can answer: why is &m[k] a compile error, why does range change order, and
// why do two writers crash the process? (Entries live in slots, and growth copies them to new
// slots. range starts at a random slot. A write is several steps, and the runtime checks a flag to
// catch a second writer in the middle of them.)
//
// The rules follow internal/runtime/maps at Go 1.27: groups of 8 slots, a small map is one group
// that can fill completely, then a table of 16 slots that doubles when it is 7/8 full; the group
// comes from the upper hash bits and probing is quadratic over groups; an iterator starts at a
// random slot; a write checks the writing flag, toggles it, stores, checks it again.
//
// Simplified: a 32-bit hash, no deletes, one table (real ones split past 1,024 slots), and each
// writer step happens at once and in the order you click.

export const GROUP = 8;
export const KEYS = [
  "acme", "globex", "initech", "umbra", "hooli", "stark", "wayne", "tyrell", "cyber", "soylent",
  "vandel", "wonka", "oscorp", "duff", "gringo", "monarch", "zorin", "nakatom", "omni", "weyland",
  "aperture", "blackm", "virtucon", "lexcorp", "pied", "massive", "sterling", "prestige", "bluth", "dunder",
];
export const MAX_KEYS = KEYS.length;

export function hash(key: string, seed: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
const rand = (x: number): number => hash("rand", x);

export type Slots = (string | null)[];
/** Entries a table takes before it grows. A single group may fill up. */
export const limit = (slots: number): number => (slots <= GROUP ? GROUP : (slots * 7) / 8);

/** The slot an insert uses: the first empty slot of the first probed group that has one. */
export function place(slots: Slots, key: string, seed: number): number {
  const groups = slots.length / GROUP;
  let g = (hash(key, seed) >>> 7) % groups;
  for (let i = 1; ; i++) {
    for (let s = 0; s < GROUP; s++) if (slots[g * GROUP + s] === null) return g * GROUP + s;
    g = (g + i) % groups;
  }
}

export function grow(slots: Slots, seed: number): Slots {
  const next: Slots = Array.from({ length: slots.length * 2 }, () => null);
  for (const k of slots) if (k !== null) next[place(next, k, seed)] = k;
  return next;
}

/** range: start at a random slot, then walk every slot once. */
export const walk = (slots: Slots, start: number): string[] =>
  slots.map((_, i) => slots[(i + start) % slots.length]).filter((k): k is string => k !== null);

// ---------------------------------------------------------------- two writers

export type Who = "A" | "B";
export const STEPS = ["check the flag is 0", "toggle the flag", "find an empty slot", "write the entry", "check the flag is 1, toggle it back"] as const;
export interface Race {
  pc: Record<Who, number>;
  /** Slot each writer picked and has not written yet. */
  pick: Record<Who, number | null>;
  slots: Slots;
  flag: 0 | 1;
  lock: Who | null;
  mutex: boolean;
  fatal: Who | null;
  order: Who[];
}
export const WRITES: Record<Who, string> = { A: "acme", B: "globex" };
export const raceStart = (mutex: boolean): Race => ({
  pc: { A: 0, B: 0 }, pick: { A: null, B: null }, slots: Array.from({ length: GROUP }, () => null), flag: 0, lock: null, mutex, fatal: null, order: [],
});
export const blocked = (r: Race, w: Who): boolean => r.mutex && r.lock !== null && r.lock !== w;
export const canStep = (r: Race, w: Who): boolean => r.fatal === null && r.pc[w] < STEPS.length && !blocked(r, w);
export const raceDone = (r: Race): boolean => r.fatal !== null || (r.pc.A === STEPS.length && r.pc.B === STEPS.length);

export function advance(r: Race, w: Who): Race {
  if (!canStep(r, w)) return r;
  const n: Race = { ...r, pc: { ...r.pc, [w]: r.pc[w] + 1 }, pick: { ...r.pick }, slots: [...r.slots], order: [...r.order, w] };
  switch (r.pc[w]) {
    case 0: if (r.mutex) n.lock = w; if (r.flag !== 0) n.fatal = w; break;
    case 1: n.flag = r.flag === 0 ? 1 : 0; break;
    case 2: n.pick[w] = r.slots.indexOf(null); break;
    case 3: n.slots[r.pick[w]!] = WRITES[w]; break;
    case 4: if (r.flag === 0) n.fatal = w; else { n.flag = 0; if (r.mutex) n.lock = null; } break;
  }
  return n;
}

/** Every order in which the two writers' steps can run. */
export function everyOrder(mutex: boolean): { orders: number; fatal: number; lost: number } {
  const total = { orders: 0, fatal: 0, lost: 0 };
  // Count complete orders, so a crash part way counts once for each way the rest could have gone.
  const ways = (a: number, b: number): number => (a === 0 || b === 0 ? 1 : ways(a - 1, b) + ways(a, b - 1));
  const go = (r: Race) => {
    if (r.fatal) { const w = ways(STEPS.length - r.pc.A, STEPS.length - r.pc.B); total.orders += w; total.fatal += w; return; }
    if (raceDone(r)) { total.orders++; if (r.slots.filter((s) => s !== null).length < 2) total.lost++; return; }
    for (const w of ["A", "B"] as Who[]) if (canStep(r, w)) go(advance(r, w));
  };
  go(raceStart(mutex));
  return total;
}

// ---------------------------------------------------------------- the playground

export interface Held { key: string; table: number; slot: number }
export interface State {
  seed: number;
  slots: Slots;
  /** Counts tables: a new number means new memory. */
  table: number;
  used: number;
  held: Held | null;
  /** Entries copied by growth so far. */
  moved: number;
  grew: boolean;
  /** The newest range runs, newest first. */
  ranges: { start: number; keys: string[] }[];
  draws: number;
  race: Race;
  found: { stale: boolean; orders: boolean; fatal: boolean; safe: boolean };
}
export type Action =
  | { type: "insert" }
  | { type: "hold"; key: string }
  | { type: "range" }
  | { type: "mutex"; on: boolean }
  | { type: "advance"; who: Who }
  | { type: "again" }
  | { type: "reset" };

function insert(s: State): State {
  if (s.used >= MAX_KEYS) return s;
  let { slots, table, moved } = s;
  const grew = s.used >= limit(slots.length);
  if (grew) { slots = grow(slots, s.seed); table++; moved += s.used; }
  const key = KEYS[s.used];
  const at = place(slots, key, s.seed);
  slots = slots.map((k, i) => (i === at ? key : k));
  return { ...s, slots, table, moved, grew, used: s.used + 1, ranges: [], found: { ...s.found, stale: s.found.stale || (s.held !== null && s.held.table !== table) } };
}

export const init = (): State => {
  let s: State = {
    seed: 7, slots: Array.from({ length: GROUP }, () => null), table: 1, used: 0, held: null, moved: 0, grew: false, ranges: [], draws: 0,
    race: raceStart(false), found: { stale: false, orders: false, fatal: false, safe: false },
  };
  for (let i = 0; i < 6; i++) s = insert(s);
  return { ...s, held: { key: "acme", table: 1, slot: s.slots.indexOf("acme") } };
};

export const stale = (s: State): boolean => s.held !== null && s.held.table !== s.table;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "insert": return insert(s);
    case "hold": { const slot = s.slots.indexOf(a.key); return slot < 0 ? s : { ...s, held: { key: a.key, table: s.table, slot } }; }
    case "range": {
      const start = rand(s.draws + 1) % s.slots.length;
      const ranges = [{ start, keys: walk(s.slots, start) }, ...s.ranges].slice(0, 3);
      return { ...s, draws: s.draws + 1, ranges, found: { ...s.found, orders: s.found.orders || new Set(ranges.map((r) => r.keys.join())).size > 1 } };
    }
    case "mutex": return { ...s, race: raceStart(a.on) };
    case "advance": {
      const race = advance(s.race, a.who);
      const both = raceDone(race) && race.fatal === null && race.slots.filter((k) => k !== null).length === 2;
      return { ...s, race, found: { ...s.found, fatal: s.found.fatal || race.fatal !== null, safe: s.found.safe || (both && race.mutex) } };
    }
    case "again": return { ...s, race: raceStart(s.race.mutex) };
    case "reset": return init();
  }
}
