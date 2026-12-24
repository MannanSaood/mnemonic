// A small LSM store that keeps the last report of twelve payment terminals.
//
// After this, the reader can answer: why are writes so cheap in an LSM store, and what do reads pay
// for it? (A write goes into memory, and a full memory table becomes one new sorted file. No file is
// ever changed, so old versions stay behind and a read may have to look into every file, newest
// first. A Bloom filter per file rules most of them out without reading them.)
//
// The memory table holds 4 terminals. Files list their first and last key, and a key outside that
// range is ruled out at once. The filters are real Bloom filters: n keys x b bits, about 0.7 x b
// hash functions. A delete writes a tombstone. Merge all files keeps the newest entry of each
// terminal and drops tombstones, which is safe because no older file is left.
// Every store also appends each write to a log. It is the same for both designs and not counted.

export const LIMIT = 4;
export const KEYS = Array.from({ length: 12 }, (_, i) => i + 1);
export const MISSING = 6;
export type Bits = 0 | 2 | 10;

export interface Entry { key: number; version: number; dead: boolean }
export interface File { id: number; entries: Entry[] }
export type Outcome = "found" | "deleted" | "absent" | "filtered" | "outside" | "later";
export interface Probe { file: number; outcome: Outcome }
export interface Read { key: number; bits: Bits; memory: boolean; probes: Probe[]; entry: Entry | null; filesRead: number }
export type Mode = "write" | "read" | "delete";
export type Guess = "none" | "one" | "all";

export interface State {
  mem: Entry[];
  /** Newest first. */
  files: File[];
  bits: Bits;
  mode: Mode;
  writes: number;
  filesWritten: number;
  nextFile: number;
  last: Read | null;
  said: string;
  guess: Guess | null;
  revealed: boolean;
}

// ---- Bloom filter ----
/** FNV-1a over the key's text, with a seed. */
function hash(key: number, seed: number): number {
  let h = 0x811c9dc5 ^ seed;
  for (const c of `T${key}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}
const positions = (key: number, bits: number, n: number) =>
  Array.from({ length: Math.max(1, Math.round(bits * Math.LN2)) }, (_, i) => (hash(key, 1) + i * (hash(key, 2) | 1)) % (bits * n));
export function mayContain(f: File, key: number, bits: Bits): boolean {
  if (bits === 0) return true;
  const set = new Set(f.entries.flatMap((e) => positions(e.key, bits, f.entries.length)));
  return positions(key, bits, f.entries.length).every((p) => set.has(p));
}

// ---- the store ----
export function read(s: Pick<State, "mem" | "files">, key: number, bits: Bits): Read {
  const inMem = s.mem.find((e) => e.key === key);
  let entry: Entry | null = inMem ?? null, filesRead = 0;
  const probes = s.files.map((f): Probe => {
    if (entry) return { file: f.id, outcome: "later" };
    if (key < f.entries[0].key || key > f.entries.at(-1)!.key) return { file: f.id, outcome: "outside" };
    if (!mayContain(f, key, bits)) return { file: f.id, outcome: "filtered" };
    filesRead++;
    entry = f.entries.find((e) => e.key === key) ?? null;
    const hit = entry as Entry | null;
    return { file: f.id, outcome: !hit ? "absent" : hit.dead ? "deleted" : "found" };
  });
  return { key, bits, memory: !!inMem, probes, entry, filesRead };
}

function put(s: State, key: number, dead: boolean): State {
  const writes = s.writes + 1;
  const mem = [...s.mem.filter((e) => e.key !== key), { key, version: writes, dead }].sort((a, b) => a.key - b.key);
  const what = dead ? `Delete T${key}: a marker went into memory` : `T${key} v${writes} went into memory`;
  if (mem.length < LIMIT) return { ...s, writes, mem, last: null, said: `${what}. No file was touched.` };
  const file = { id: s.nextFile, entries: mem };
  return { ...s, writes, mem: [], files: [file, ...s.files], nextFile: s.nextFile + 1, filesWritten: s.filesWritten + 1, last: null,
    said: `${what} and filled it. The ${LIMIT} entries were written out in one go, as the new file ${file.id}.` };
}

export function merge(s: State): State {
  if (s.files.length < 2) return s;
  const newest = new Map<number, Entry>();
  for (const f of s.files) for (const e of f.entries) if (!newest.has(e.key)) newest.set(e.key, e);
  const before = s.files.reduce((n, f) => n + f.entries.length, 0);
  const entries = [...newest.values()].filter((e) => !e.dead).sort((a, b) => a.key - b.key);
  const files = entries.length ? [{ id: s.nextFile, entries }] : [];
  return { ...s, files, nextFile: s.nextFile + 1, filesWritten: s.filesWritten + files.length, last: null,
    said: `${s.files.length} files became ${files.length}. Of ${before} entries, ${before - entries.length} were old versions or delete markers and are gone.` };
}

const FIRST = [1, 4, 7, 9, 2, 4, 8, 9, 3, 5, 7, 10, 1, 4, 11, 12];
export function init(): State {
  const empty: State = { mem: [], files: [], bits: 0, mode: "read", writes: 0, filesWritten: 0, nextFile: 1, last: null, said: "", guess: null, revealed: false };
  return { ...FIRST.reduce((s, k) => put(s, k, false), empty), said: "16 reports were written before you came. Press a terminal to read it." };
}
/** The same reports again, in an order that touches other terminals first. */
export const MORE = [2, 5, 8, 11, 3, 7, 9, 12];

export type Action =
  | { type: "guess"; guess: Guess } | { type: "mode"; mode: Mode } | { type: "press"; key: number }
  | { type: "more" } | { type: "merge" } | { type: "bits"; bits: Bits } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "mode": return { ...s, mode: a.mode };
    case "press": {
      if (s.mode !== "read") return put(s, a.key, s.mode === "delete");
      const last = read(s, a.key, s.bits);
      return { ...s, last, said: say(last), revealed: s.revealed || (!last.entry && s.bits === 0) };
    }
    case "more": return MORE.reduce((x, k) => put(x, k, false), s);
    case "merge": return merge(s);
    case "bits": {
      // repeat the last read, so the difference is visible at once
      const last = s.last ? read(s, s.last.key, a.bits) : null;
      return { ...s, bits: a.bits, last, said: last ? say(last) : s.said };
    }
    case "reset": return init();
  }
}

const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;
function say(r: Read): string {
  if (r.memory) return `T${r.key} is in memory${r.entry!.dead ? ", as a delete marker, so it does not exist" : ""}. No file was read.`;
  const cost = r.filesRead ? `after reading ${files(r.filesRead)}` : "without reading a file";
  if (!r.entry) return `T${r.key} is nowhere. The store knows that ${cost}.`;
  if (r.entry.dead) return `T${r.key} has a delete marker, found ${cost}. It hides every older version.`;
  return `T${r.key} v${r.entry.version}, found ${cost}. Older files were not needed.`;
}
export function summary(s: State): string | null {
  if (!s.last) return null;
  const off = read(s, s.last.key, 0).filesRead, on = read(s, s.last.key, 10).filesRead;
  return `${s.writes} reports made ${files(s.filesWritten)}, and none was changed afterwards. Updating in place would have rewritten a page ${s.writes} times. Your read of T${s.last.key} costs ${files(off)} without filters and ${files(on)} with 10 bits per key.`;
}
