// Purpose: after this, the reader can answer "How many blocks does the disk touch when I read or
// create one small file, and what can run out besides space?"
// Insight: a file is an inode plus pointers to blocks, and a folder is a file of names and inode
// numbers. So a path is a chain that alternates between the two, and a new file changes several
// structures. A body appended to a file that already exists changes far fewer.
//
// A disk of 32 blocks. The reader follows the pointers by pressing blocks.

export const BLOCKS = 32;
export const SUPER = 0, INODE_MAP = 1, BLOCK_MAP = 2, TABLE = 3, TABLE_BLOCKS = 5, FIRST_DATA = 8;
/** 4 KiB blocks and 256-byte inodes */
export const PER_BLOCK = 16;
export const inodeBlock = (ino: number) => TABLE + Math.floor((ino - 1) / PER_BLOCK);

export type Kind = "super" | "map" | "table" | "data";
export const kindOf = (b: number): Kind => (b === SUPER ? "super" : b < TABLE ? "map" : b < FIRST_DATA ? "table" : "data");

interface Node { ino: number; block: number; dir?: Record<string, number> }
const NODES: Node[] = [
  { ino: 2, block: 12, dir: { hooks: 18 } },
  { ino: 18, block: 9, dir: { "0412": 35, "0311": 36 } },
  { ino: 35, block: 20, dir: { "evt_7.json": 52, "evt_8.json": 53, "day.pack": 54 } },
  { ino: 36, block: 21, dir: { "evt_3.json": 70 } },
  { ino: 52, block: 15 }, { ino: 53, block: 17 }, { ino: 54, block: 23 }, { ino: 70, block: 16 },
];
const node = (ino: number) => NODES.find((n) => n.ino === ino)!;

export interface Touch { block: number; says: string }
/** Every block that opening and reading a path needs, in order. */
export function chain(path: string): Touch[] {
  const names = path.split("/").filter(Boolean);
  const out: Touch[] = [];
  let n = node(2), label = "/";
  for (const name of names) {
    out.push({ block: inodeBlock(n.ino), says: `Inode ${n.ino} is the folder ${label}. Its contents are in block ${n.block}.` });
    const next = n.dir![name];
    out.push({ block: n.block, says: `The folder ${label} has a name for us: ${name} is inode ${next}. That inode is in block ${inodeBlock(next)}.` });
    n = node(next); label = name;
  }
  out.push({ block: inodeBlock(n.ino), says: `Inode ${n.ino} is the file ${label}, 2 KB long. Its contents are in block ${n.block}.` });
  out.push({ block: n.block, says: `Here is the body of ${label}.` });
  return out;
}
export const PATH = "/hooks/0412/evt_7.json";
export const FIRST = chain(PATH);

export type Op = "again" | "sibling" | "otherDay" | "create" | "append";
export interface Result { op: Op; title: string; reads: number[]; writes: number[]; why: string }

export type Size = 2 | 8 | 64;
export const DISK_BLOCKS = 131_072_000; // 500 GiB in 4 KiB blocks
export const DISK_INODES = 32_768_000; // what mke2fs makes for it by default, one for every 16 KiB
/** Fill a 500 GiB disk with files of one size. The file system's own blocks are left out. */
export function fill(kib: Size) {
  const each = Math.ceil(kib / 4);
  const files = Math.min(DISK_INODES, Math.floor(DISK_BLOCKS / each));
  return { files, inodes: files / DISK_INODES, space: (files * each) / DISK_BLOCKS, out: files === DISK_INODES ? "inodes" as const : "space" as const };
}

export type Guess = "one" | "three" | "eight";
export interface State {
  /** how many blocks of the first chain have been read */
  at: number;
  wrong: number | null;
  misses: number;
  cache: number[];
  /** blocks taken since the start, by new files and the pack */
  taken: number[];
  created: number;
  appended: number;
  /** the last block of day.pack */
  tail: number;
  last: Result | null;
  seen: Partial<Record<Op, { reads: number; writes: number }>>;
  size: Size | null;
  guess: Guess | null;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "press"; block: number }
  | { type: "op"; op: Op }
  | { type: "size"; size: Size }
  | { type: "reset" };

export const init = (): State => ({ at: 0, wrong: null, misses: 0, cache: [], taken: [], created: 0, appended: 0, tail: 23, last: null, seen: {}, size: null, guess: null });
export const found = (s: State) => s.at === FIRST.length;
export const MAX_NEW = 4;
export const usedData = (s: State) => [...NODES.map((n) => n.block), ...s.taken];
const freeBlock = (s: State) => { const used = usedData(s); for (let b = FIRST_DATA; ; b++) if (!used.includes(b)) return b; };
export const canDo = (s: State, op: Op) => found(s) && (op === "create" ? s.created < MAX_NEW : op === "append" ? s.appended < MAX_NEW : true);

const uniq = (xs: number[]) => [...new Set(xs)];
const uncached = (s: State, blocks: number[]) => uniq(blocks).filter((b) => !s.cache.includes(b));

function run(s: State, op: Op): Result {
  const read = (path: string, title: string, why: (n: number) => string): Result => {
    const reads = uncached(s, chain(path).map((t) => t.block));
    return { op, title, reads, writes: [], why: why(reads.length) };
  };
  switch (op) {
    case "again": return read(PATH, "Read evt_7.json again", () => "Every block of the chain is in memory now, so the disk does nothing.");
    case "sibling": return read("/hooks/0412/evt_8.json", "Read evt_8.json, in the same folder",
      (n) => (n ? "The folders are in memory, and its inode sits in the same block as the one for evt_7. Only the body is new." : "It was read before, so everything is in memory."));
    case "otherDay": return read("/hooks/0311/evt_3.json", "Read evt_3.json, from another day",
      (n) => (n ? "The way to /hooks is known. The other day's names, the file's inode and its body are new." : "It was read before, so everything is in memory."));
    case "create": {
      const name = `evt_${9 + s.created}.json`, block = freeBlock(s);
      return {
        op, title: `Create ${name}`, reads: uncached(s, [INODE_MAP, BLOCK_MAP]),
        writes: [INODE_MAP, inodeBlock(55 + s.created), 20, inodeBlock(35), BLOCK_MAP, block],
        why: `An inode is marked as used and filled in. The folder gets the name, and its own inode gets a new time. Block ${block} is marked as used and gets the body.`,
      };
    }
    case "append": {
      // day.pack ends in the middle of block 23, so every second body needs a new block
      const grows = s.appended % 2 === 1;
      const block = grows ? freeBlock(s) : s.tail;
      return {
        op, title: "Append the same body to day.pack", reads: grows ? uncached(s, [BLOCK_MAP]) : uncached(s, [block]),
        writes: grows ? [BLOCK_MAP, block, inodeBlock(54)] : [block, inodeBlock(54)],
        why: grows ? "The last block is full, so the pack gets another one. The bitmap, the inode and the new block change. The folder does not."
          : "There is room in the last block. Only that block and the inode, with the new length, change.",
      };
    }
  }
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "press": {
      if (found(s)) return s;
      const want = FIRST[s.at].block;
      if (a.block !== want) return { ...s, wrong: a.block, misses: s.misses + 1 };
      return { ...s, at: s.at + 1, wrong: null, cache: uniq([...s.cache, a.block]) };
    }
    case "op": {
      if (!canDo(s, a.op)) return s;
      const last = run(s, a.op), block = freeBlock(s);
      const grew = last.writes.includes(BLOCK_MAP);
      return {
        ...s, last,
        taken: grew ? [...s.taken, block] : s.taken,
        created: s.created + (a.op === "create" ? 1 : 0),
        appended: s.appended + (a.op === "append" ? 1 : 0),
        tail: a.op === "append" && grew ? block : s.tail,
        cache: uniq([...s.cache, ...last.reads, ...last.writes]),
        seen: { ...s.seen, [a.op]: s.seen[a.op] ?? { reads: last.reads.length, writes: last.writes.length } },
      };
    }
    case "size": return { ...s, size: a.size };
    case "reset": return init();
  }
}
