// Half a year of purges: the same rows in two indexes, one with rising keys and one with random keys.
//
// After this, the reader can answer: we delete 90% of the old rows every week, so why does the
// index keep growing? (An index page gets its space back in two ways only: a new key lands in it,
// or it becomes empty. Rising keys never come back to an old page, so a few rows left on each one
// hold the page for good. Random keys refill old pages and split them. Delete whole ranges, and
// rising keys win.)
//
// Every week adds WEEK rows and then purges the rows of earlier weeks. One row in KEEP is a failed
// delivery, which has to be kept. "stay" leaves it in the table. "move" copies it to another table
// and deletes every old row. Both indexes hold the same rows, and only the order of keys differs.
// Pages hold CAP entries instead of a few hundred. The rules are those of PostgreSQL: a full page
// at the right edge keeps 90% when the new key is the largest, any other full page splits in half,
// a page that becomes empty can be used again (never the rightmost), and pages are not merged.
// VACUUM is taken to run after each purge. Reused pages stay in the file, so the file does not
// shrink until a rebuild.

export const CAP = 10, WEEK = 120, KEEP = 10, MAX_WEEKS = 26, RIGHT_FILL = 9;
export type Purge = "stay" | "move";
export type Kind = "rising" | "random";
export type Fill = 100 | 70;
export type Guess = "small" | "grows" | "splits";
export interface Entry { key: number; id: number }
/** A leaf covers the keys from `low` up to the `low` of the next leaf. */
export interface Leaf { low: number; entries: Entry[] }
export interface Index {
  leaves: Leaf[];
  /** Pages in the file: used ones and ones that wait for reuse. */
  file: number;
  /** What the last week of inserts did. */
  touched: number;
  splits: number;
}
export interface State {
  week: number;
  purge: Purge;
  fill: Fill;
  guess: Guess | null;
  revealed: boolean;
  rising: Index;
  random: Index;
  /** Page counts at the end of each week. */
  history: { week: number; rising: number; random: number; purge: Purge }[];
  rebuilt: boolean;
  /** Splits in the random index in the first week after a rebuild, by fill. */
  storm: { fill: Fill; splits: number } | null;
  note: string;
}

/** A fixed scramble of the id, so every reader gets the same "random" keys. */
export function scramble(id: number): number {
  let x = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) + id / 1e6;
}
export const keyOf = (kind: Kind, id: number) => (kind === "rising" ? id : scramble(id));
export const weekOf = (id: number) => Math.floor(id / WEEK) + 1;
export const failed = (id: number) => id % KEEP === 3;

const empty = (): Index => ({ leaves: [{ low: -1, entries: [] }], file: 1, touched: 0, splits: 0 });

/** Inserts entries one by one and returns a new index. */
export function insertAll(ix: Index, entries: Entry[]): Index {
  const leaves = ix.leaves.map((l) => ({ low: l.low, entries: [...l.entries] }));
  const touched = new Set<Leaf>();
  let splits = 0;
  for (const e of entries) {
    let i = leaves.length - 1;
    while (i > 0 && leaves[i].low > e.key) i--;
    let leaf = leaves[i];
    if (leaf.entries.length >= CAP) {
      const atEdge = i === leaves.length - 1 && e.key > leaf.entries[leaf.entries.length - 1].key;
      const right = leaf.entries.splice(atEdge ? RIGHT_FILL : CAP / 2);
      const next: Leaf = { low: right.length ? right[0].key : e.key, entries: right };
      leaves.splice(i + 1, 0, next);
      touched.add(leaf).add(next);
      splits++;
      if (e.key >= next.low) leaf = next;
    }
    const at = leaf.entries.findIndex((x) => x.key > e.key);
    leaf.entries.splice(at < 0 ? leaf.entries.length : at, 0, e);
    touched.add(leaf);
  }
  return { leaves, file: Math.max(ix.file, leaves.length), touched: touched.size, splits };
}

/** Deletes entries. Leaves that become empty go away, except the rightmost one. */
export function removeWhere(ix: Index, gone: (id: number) => boolean): Index {
  const leaves: Leaf[] = [];
  let low: number | null = null;
  ix.leaves.forEach((l, i) => {
    const entries = l.entries.filter((e) => !gone(e.id));
    if (entries.length === 0 && i < ix.leaves.length - 1) { low ??= l.low; return; }
    leaves.push({ low: low ?? l.low, entries });
    low = null;
  });
  return { ...ix, leaves };
}

/** REINDEX: the same entries, packed in order. */
export function rebuild(ix: Index, fill: Fill): Index {
  const all = ix.leaves.flatMap((l) => l.entries), per = (CAP * fill) / 100;
  if (all.length === 0) return empty();
  const leaves: Leaf[] = [];
  for (let i = 0; i < all.length; i += per) leaves.push({ low: i === 0 ? -1 : all[i].key, entries: all.slice(i, i + per) });
  return { leaves, file: leaves.length, touched: 0, splits: 0 };
}

export const rows = (ix: Index) => ix.leaves.reduce((n, l) => n + l.entries.length, 0);
export const density = (ix: Index) => Math.round((100 * rows(ix)) / (ix.leaves.length * CAP));

function week(s: State): State {
  if (s.week >= MAX_WEEKS) return s;
  const w = s.week + 1, first = (w - 1) * WEEK;
  const ids = Array.from({ length: WEEK }, (_, i) => first + i);
  const gone = (id: number) => weekOf(id) < w && (s.purge === "move" || !failed(id));
  const run = (kind: Kind) => removeWhere(insertAll(s[kind], ids.map((id) => ({ id, key: keyOf(kind, id) }))), gone);
  const rising = run("rising"), random = run("random");
  return {
    ...s, week: w, rising, random, revealed: s.revealed || (w >= 8 && s.purge === "stay"),
    storm: s.rebuilt ? { fill: s.fill, splits: random.splits } : s.storm, rebuilt: false,
    history: [...s.history, { week: w, rising: rising.leaves.length, random: random.leaves.length, purge: s.purge }],
    note: `Week ${w}: ${WEEK} rows added, old rows purged. The inserts wrote to ${rising.touched} pages of the rising index and ${random.touched} of the random one.`,
  };
}

export const init = (): State => ({
  week: 0, purge: "stay", fill: 100, guess: null, revealed: false, rising: empty(), random: empty(),
  history: [], rebuilt: false, storm: null, note: "Both indexes are empty.",
});

export type Action =
  | { type: "guess"; guess: Guess } | { type: "weeks"; n: number } | { type: "purge"; purge: Purge }
  | { type: "fill"; fill: Fill } | { type: "rebuild" } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "weeks": { let n = s; for (let i = 0; i < a.n; i++) n = week(n); return n; }
    case "purge": return { ...s, purge: a.purge };
    case "fill": return { ...s, fill: a.fill };
    case "rebuild": {
      if (s.week === 0) return s;
      const rising = rebuild(s.rising, s.fill), random = rebuild(s.random, s.fill);
      return { ...s, rising, random, rebuilt: true, note: `Rebuilt with pages ${s.fill}% full: ${rising.leaves.length} pages each. Run a week and count the splits.` };
    }
    case "reset": return init();
  }
}

export function summary(s: State): string | null {
  if (!s.revealed) return null;
  const live = rows(s.rising), a = s.rising.leaves.length, b = s.random.leaves.length;
  const parts = [`After ${s.week} weeks both indexes hold the same ${live} rows. The rising keys need ${a} pages, ${density(s.rising)}% full, and the random keys ${b}, ${density(s.random)}% full.`];
  const last = s.history[s.history.length - 1];
  if (last?.purge === "move") parts.push(`Purging whole weeks left nothing behind on the old pages, and last week's inserts wrote to ${s.rising.touched} rising pages against ${s.random.touched} random ones.`);
  if (s.storm) parts.push(`In the week after your rebuild at ${s.storm.fill}%, the random index split ${s.storm.splits} pages.`);
  return parts.join(" ");
}
