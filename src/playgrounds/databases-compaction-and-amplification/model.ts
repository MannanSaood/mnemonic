// The reader is the compactor of a small append-only store, and competes with four fixed rules.
//
// After this, the reader can answer: why does no merge rule win? (Merging often writes the same
// entries again and again. Merging seldom leaves many files for a read to open, and old versions
// on the disk. A rule chooses which of the three to pay.)
//
// The store counts the usage of 48 meters. Every flush brings 4 entries, for 4 different meters, as
// one new file, the newest. The order of meters is fixed, so every rule gets the same input. A merge
// takes the newest files and makes one file of them, with the newest entry per meter.
// Written: entries written to files, for each entry that came in (the log is left out).
// Files per read: files that a read has to open for a meter that is in none of them, without filters.
// Room: entries on disk, for each meter that has a value. Files and room are averages over the run,
// taken before each flush and at the end. The room that a running merge needs is left out.

export const METERS = 48;
export const PER_FLUSH = 4;
export const LAST = 32;
/** Four files of a size become one. */
export const TIER = 4;
/** Levels: how many entries the first level may hold, and how much more each next one. */
export const LEVEL_BASE = 8, LEVEL_FACTOR = 4;

export type Rule = "hand" | "always" | "levels" | "sizes" | "never";
export type Guess = "same" | "three" | "ten";
/** level: the tier for "sizes", the level for "levels", 0 otherwise. */
export interface Run { id: number; meters: number[]; level: number }
export interface Store { runs: Run[]; /** oldest first */ flushes: number; written: number; filesSum: number; roomSum: number; samples: number; nextId: number }
export interface State { rule: Rule; store: Store; said: string; guess: Guess | null; revealed: boolean }

/** The 4 meters of flush n (from 0). A fixed pseudo-random order. */
export function incoming(n: number): number[] {
  const out: number[] = [];
  let x = (n + 1) * 2654435761 >>> 0;
  while (out.length < PER_FLUSH) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const m = (x >>> 16) % METERS;
    if (!out.includes(m)) out.push(m);
  }
  return out.sort((a, b) => a - b);
}

const empty = (): Store => ({ runs: [], flushes: 0, written: 0, filesSum: 0, roomSum: 0, samples: 0, nextId: 1 });
export const live = (s: Store) => new Set(s.runs.flatMap((r) => r.meters)).size;
export const stored = (s: Store) => s.runs.reduce((n, r) => n + r.meters.length, 0);

/** Merge the newest `n` files into one. */
export function merge(s: Store, n: number, level = 0): Store {
  if (n < 2 || n > s.runs.length) return s;
  const meters = [...new Set(s.runs.slice(-n).flatMap((r) => r.meters))].sort((a, b) => a - b);
  return { ...s, runs: [...s.runs.slice(0, -n), { id: s.nextId, meters, level }], nextId: s.nextId + 1, written: s.written + meters.length };
}

function sample(s: Store): Store {
  if (!s.flushes) return s;
  return { ...s, samples: s.samples + 1, filesSum: s.filesSum + s.runs.length, roomSum: s.roomSum + stored(s) / live(s) };
}

export function flush(before: Store, rule: Rule): Store {
  if (before.flushes >= LAST) return before;
  let s = sample(before);
  const meters = incoming(s.flushes);
  s = { ...s, runs: [...s.runs, { id: s.nextId, meters, level: 0 }], nextId: s.nextId + 1, flushes: s.flushes + 1, written: s.written + meters.length };
  if (rule === "always") return merge(s, s.runs.length);
  if (rule === "sizes") {
    for (let n = s.runs.length; n >= TIER && s.runs[n - TIER].level === s.runs[n - 1].level; n = s.runs.length) s = merge(s, TIER, s.runs[n - 1].level + 1);
    return s;
  }
  if (rule === "levels") {
    // the new file goes into level 1; a level that is too large goes into the next one
    s = s.runs.length > 1 && s.runs.at(-2)!.level === 1 ? merge(s, 2, 1) : relabel(s, 1);
    for (let l = 1; s.runs.at(-1)!.meters.length > LEVEL_BASE * LEVEL_FACTOR ** (l - 1); l++) {
      s = s.runs.length > 1 && s.runs.at(-2)!.level === l + 1 ? merge(s, 2, l + 1) : relabel(s, l + 1);
    }
  }
  return s;
}
/** Moving a file one level down without merging it writes nothing. */
const relabel = (s: Store, level: number): Store => ({ ...s, runs: s.runs.map((r, i) => (i === s.runs.length - 1 ? { ...r, level } : r)) });

export interface Score { written: number; files: number; room: number }
export function score(s: Store): Score | null {
  if (!s.flushes) return null;
  const t = sample(s);
  return { written: t.written / (t.flushes * PER_FLUSH), files: t.filesSum / t.samples, room: t.roomSum / t.samples };
}
export const RULES: Exclude<Rule, "hand">[] = ["always", "levels", "sizes", "never"];
export function runRule(rule: Rule, flushes: number): Store {
  let s = empty();
  for (let i = 0; i < flushes; i++) s = flush(s, rule);
  return s;
}

export const init = (): State => ({
  rule: "hand", store: empty(), guess: null, revealed: false,
  said: "The store is empty. Bring in some data. Then press a file to merge it with all newer ones.",
});

export type Action =
  | { type: "guess"; guess: Guess } | { type: "rule"; rule: Rule } | { type: "flush"; times: number } | { type: "merge"; id: number } | { type: "reset" };

const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "rule": {
      // the same data again, under the other rule
      if (a.rule === "hand") return { ...s, rule: "hand", store: empty(), said: "You decide again. The store is empty." };
      const store = runRule(a.rule, s.store.flushes);
      return { ...s, rule: a.rule, store, said: store.flushes ? `The same ${store.flushes} flushes with this rule: ${files(store.runs.length)} on disk, ${store.written} entries written.` : "The store is empty. Bring in some data.",
        revealed: s.revealed || (a.rule === "always" && store.flushes === LAST) };
    }
    case "flush": {
      if (s.store.flushes >= LAST) return s;
      let store = s.store;
      for (let i = 0; i < a.times; i++) store = flush(store, s.rule);
      const came = (store.flushes - s.store.flushes) * PER_FLUSH, wrote = store.written - s.store.written;
      return { ...s, store, revealed: s.revealed || (s.rule === "always" && store.flushes === LAST),
        said: `${came} entries came in, and ${wrote} were written to files. ${files(store.runs.length)[0].toUpperCase()}${files(store.runs.length).slice(1)} on disk now.` };
    }
    case "merge": {
      const i = s.store.runs.findIndex((r) => r.id === a.id), n = s.store.runs.length - i;
      if (s.rule !== "hand" || i < 0 || n < 2) return s;
      const store = merge(s.store, n), before = s.store.runs.slice(i).reduce((k, r) => k + r.meters.length, 0), after = store.runs.at(-1)!.meters.length;
      return { ...s, store, said: `${files(n)} became one. ${after} entries were written again, and ${before - after} old versions are gone.` };
    }
    case "reset": return init();
  }
}

export const NAMES: Record<Rule, string> = { hand: "You", always: "Merge all, each time", levels: "Levels", sizes: "Four of a size", never: "Never merge" };
const f = (x: number) => x.toFixed(1);
/** The reader's run beside the four rules on the same data. */
export function summary(s: State): string | null {
  const mine = score(s.store);
  if (!mine || s.store.flushes < 8) return null;
  const always = score(runRule("always", s.store.flushes))!, never = score(runRule("never", s.store.flushes))!;
  return `${s.store.flushes} flushes. ${s.rule === "hand" ? "Your merging" : `The rule "${NAMES[s.rule]}"`} wrote each entry ${f(mine.written)} times, left ${f(mine.files)} files for a read to open, and took ${f(mine.room)} times the room of the data. Merging all each time gives ${f(always.written)}, ${f(always.files)} and ${f(always.room)}. Never merging gives ${f(never.written)}, ${f(never.files)} and ${f(never.room)}.`;
}
