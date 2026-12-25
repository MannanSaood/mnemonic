// Sequences playground: a retry queue and a table of counters, both kept in lists.
//
// Purpose. After this, the reader can answer: "Which end of the list does this line touch, and
// what does it have to move?" and "I changed one cell. Why did three change?"
// A list is one packed row of references. Taking the first one out moves all the others one place.
// Copying or repeating the row copies references, so the rows of a table can be one list.
//
// Counts are exact for CPython: pop(0) moves n - 1 references and insert(0, x) moves n
// (Objects/listobject.c, ins1 and list_pop_impl). Left out: the block that is copied when an
// append finds no room, which adds a small constant per append. A deque moves nothing at its ends.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type End = "front" | "end";
export const SIZES = [1_000, 20_000, 200_000] as const;
export const REF_BYTES = 8;
export const MAX_SHOWN = 10;
export const START_JOBS = 6;

/** References a list of n items moves for one add or one take. */
export const addMoves = (n: number, end: End) => (end === "front" ? n : 0);
export const takeMoves = (n: number, end: End) => (end === "front" ? n - 1 : 0);

export interface Setup { add: End; take: End; n: number }
export interface Run { key: string; setup: Setup; filling: number; emptying: number; total: number; oldestFirst: boolean }

/** Add n jobs to an empty list, then take all of them. */
export function backlog(s: Setup): Run {
  const all = (s.n * (s.n - 1)) / 2; // 0 + 1 + ... + (n - 1), both for adding and for taking at the front
  const filling = s.add === "front" ? all : 0, emptying = s.take === "front" ? all : 0;
  return { key: `${s.add}|${s.take}|${s.n}`, setup: { ...s }, filling, emptying, total: filling + emptying, oldestFirst: s.add !== s.take };
}

/* ---------------- the table: rows are references to lists ---------------- */

export type Build = "times" | "comprehension";
export type Copy = "none" | "slice" | "rows";
export const ROWS = 3, COLS = 4;
export interface Table {
  /** every list object, by its id */
  lists: Record<string, number[]>;
  table: string[];
  copy: string[] | null;
  copyKind: Copy;
  clicks: number;
  last: { list: string; col: number; shownIn: number; inCopy: number } | null;
}
const zeros = () => new Array<number>(COLS).fill(0);

export function build(kind: Build): Table {
  const table = kind === "times" ? ["A", "A", "A"] : ["A", "B", "C"];
  return { lists: Object.fromEntries(table.map((id) => [id, zeros()])), table, copy: null, copyKind: "none", clicks: 0, last: null };
}

export function copyOf(t: Table, kind: Copy): Table {
  const lists = Object.fromEntries(Object.entries(t.lists).filter(([id]) => t.table.includes(id)));
  if (kind === "none") return { ...t, lists, copy: null, copyKind: kind, last: null };
  if (kind === "slice") return { ...t, lists, copy: [...t.table], copyKind: kind, last: null };
  const ids = ["X", "Y", "Z"];
  ids.forEach((id, i) => { lists[id] = [...t.lists[t.table[i]]]; });
  return { ...t, lists, copy: ids, copyKind: kind, last: null };
}

/** table[row][col] += 1 */
export function hit(t: Table, row: number, col: number): Table {
  const id = t.table[row];
  const lists = { ...t.lists, [id]: t.lists[id].map((v, i) => (i === col ? v + 1 : v)) };
  const inCopy = (t.copy ?? []).filter((x) => x === id).length;
  return { ...t, lists, clicks: t.clicks + 1, last: { list: id, col, shownIn: t.table.filter((x) => x === id).length, inCopy } };
}

/* ---------------- state ---------------- */

export type Guess = "none" | "once" | "square";
export interface Seen { threeRows: boolean; copyChanged: boolean; copyHeld: boolean }
export interface State {
  setup: Setup;
  jobs: number[];
  next: number;
  last: { what: "add" | "take"; job: number; moved: number[] } | null;
  /** moved by the list in the small row above, since the last reset */
  moved: number;
  guess: Guess | null;
  runs: Run[];
  latest: Run | null;
  build: Build;
  table: Table;
  seen: Seen;
}
export type Action =
  | { type: "add-at"; end: End }
  | { type: "take-from"; end: End }
  | { type: "size"; n: number }
  | { type: "add" }
  | { type: "take" }
  | { type: "backlog" }
  | { type: "guess"; guess: Guess }
  | { type: "build"; build: Build }
  | { type: "copy"; copy: Copy }
  | { type: "hit"; row: number; col: number }
  | { type: "reset" };

const row = () => Array.from({ length: START_JOBS }, (_, i) => i + 1);
export function init(): State {
  return {
    setup: { add: "end", take: "front", n: 200_000 }, jobs: row(), next: START_JOBS + 1, last: null, moved: 0,
    guess: null, runs: [], latest: null, build: "times", table: build("times"),
    seen: { threeRows: false, copyChanged: false, copyHeld: false },
  };
}

/** The question is about emptying 200,000 jobs with pop(0). */
export const revealed = (s: State) => s.runs.some((r) => r.setup.take === "front" && r.setup.n === 200_000);

export interface Challenge { id: string; text: string; met: (s: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "zero", text: "Find the ends at which the list moves nothing, and look at the order in which the jobs come out.", met: (s) => s.runs.some((r) => r.total === 0) },
  { id: "both", text: "Add at the front and take from the end. The list is slow again, now while it fills.", met: (s) => s.runs.some((r) => r.filling > 0 && r.emptying === 0) },
  { id: "rows", text: "Change three rows of the table with one click.", met: (s) => s.seen.threeRows },
  { id: "copy", text: "Make a copy of the table that stays as it was when you click the table.", met: (s) => s.seen.copyHeld },
];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "add-at": return { ...s, setup: { ...s.setup, add: a.end }, jobs: row(), next: START_JOBS + 1, last: null, moved: 0, latest: null };
    case "take-from": return { ...s, setup: { ...s.setup, take: a.end }, jobs: row(), next: START_JOBS + 1, last: null, moved: 0, latest: null };
    case "size": return { ...s, setup: { ...s.setup, n: a.n }, latest: null };
    case "add": {
      if (s.jobs.length >= MAX_SHOWN) return s;
      const front = s.setup.add === "front", moved = front ? s.jobs : [];
      return { ...s, jobs: front ? [s.next, ...s.jobs] : [...s.jobs, s.next], next: s.next + 1, last: { what: "add", job: s.next, moved }, moved: s.moved + moved.length };
    }
    case "take": {
      if (s.jobs.length === 0) return s;
      const front = s.setup.take === "front";
      const job = front ? s.jobs[0] : s.jobs[s.jobs.length - 1];
      const rest = front ? s.jobs.slice(1) : s.jobs.slice(0, -1), moved = front ? rest : [];
      return { ...s, jobs: rest, last: { what: "take", job, moved }, moved: s.moved + moved.length };
    }
    case "backlog": {
      const r = backlog(s.setup);
      return { ...s, latest: r, runs: [...s.runs.filter((x) => x.key !== r.key), r] };
    }
    case "guess": return s.guess || revealed(s) ? s : { ...s, guess: a.guess };
    case "build": return { ...s, build: a.build, table: build(a.build) };
    case "copy": return { ...s, table: copyOf(s.table, a.copy) };
    case "hit": {
      const t = hit(s.table, a.row, a.col), l = t.last!;
      return { ...s, table: t, seen: {
        threeRows: s.seen.threeRows || l.shownIn === 3,
        copyChanged: s.seen.copyChanged || l.inCopy > 0,
        copyHeld: s.seen.copyHeld || (t.copy !== null && l.inCopy === 0),
      } };
    }
  }
}

/** 19999900000 -> "about 20 billion"; small numbers stay exact. */
export function say(n: number): string {
  if (n < 1e6) return n.toLocaleString("en-US");
  const [d, unit] = n >= 1e9 ? [1e9, "billion"] : [1e6, "million"];
  return `about ${Math.round(n / d)} ${unit}`;
}
