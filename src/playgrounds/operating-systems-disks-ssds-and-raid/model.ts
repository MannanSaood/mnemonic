// Purpose: after this, the reader can answer "Why do both a hard disk and an SSD prefer one long
// write, and what does RAID not protect me from?"
// Insight: the hard disk pays to move to each place. The SSD pays later, when it must copy live
// pages out of a block before it can erase it. RAID computes a dead disk's blocks from the others,
// and it repeats a delete on all of them.
//
// Part 1 is a small model of both devices with 48 slots. Times are for a 7,200 rpm disk with a
// simplified seek curve. Part 2 is RAID 5 on four disks, with real XOR parity.

export type Pattern = "scattered" | "run";
export type Guess = "hdd" | "ssd" | "both";
export const SLOTS = 48;
export const BATCH = 8;
export const PER_BLOCK = 8;
export const BLOCKS = 8;
export const TARGET = 80;

const ROTATION = 60_000 / 7200 / 2; // half a turn on average: 4.17 ms
const TRANSFER = 0.02; // 4 KiB at 200 MB/s
/** Moving the arm costs a fixed start and then grows with the distance. */
export const seekMs = (from: number, to: number) => (from === to ? 0 : 2 + (14 * Math.abs(to - from)) / (SLOTS - 1));

export interface Hdd { head: number; ms: number; moves: number; path: number[] }
export interface Page { slot: number; live: boolean }
export interface Ssd { blocks: (Page | null)[][]; open: number; written: number; copied: number; erased: number }

export function newSsd(): Ssd {
  const full = SLOTS / PER_BLOCK;
  const blocks = Array.from({ length: BLOCKS }, (_, b) => Array.from({ length: PER_BLOCK }, (_, p) => (b < full ? { slot: b * PER_BLOCK + p, live: true } : null)));
  return { blocks, open: full, written: 0, copied: 0, erased: 0 };
}
export const newHdd = (): Hdd => ({ head: 0, ms: 0, moves: 0, path: [] });

/** One write after the other. The next slot in a run passes under the head without a seek. */
export function hddWrite(d: Hdd, slots: number[]): Hdd {
  let { head, ms, moves } = d;
  slots.forEach((s, i) => {
    if (i === 0 || s !== head + 1) { ms += seekMs(head, s) + ROTATION; moves++; }
    ms += TRANSFER;
    head = s;
  });
  return { head, ms, moves, path: slots };
}

const liveIn = (b: (Page | null)[]) => b.filter((p) => p?.live).length;
const isEmpty = (b: (Page | null)[]) => b.every((p) => p === null);

/** A page cannot be overwritten. New data goes to an empty page, and only whole blocks are erased. */
export function ssdWrite(d: Ssd, slots: number[]): Ssd {
  const s: Ssd = { ...d, blocks: d.blocks.map((b) => b.map((p) => (p ? { ...p } : null))) };
  const put = (slot: number) => {
    const at = s.blocks[s.open].indexOf(null);
    s.blocks[s.open][at] = { slot, live: true };
  };
  const nextBlock = () => {
    const empty = s.blocks.flatMap((b, i) => (isEmpty(b) ? [i] : []));
    if (empty.length > 1) { s.open = empty[0]; return; }
    // one spare block left: empty the block with the fewest live pages into it, then erase that block
    let victim = -1;
    s.blocks.forEach((b, i) => { if (!isEmpty(b) && (victim < 0 || liveIn(b) < liveIn(s.blocks[victim]))) victim = i; });
    const keep = s.blocks[victim].filter((p) => p?.live).map((p) => p!.slot);
    s.blocks[victim] = s.blocks[victim].map(() => null);
    s.open = empty[0];
    keep.forEach(put);
    s.copied += keep.length;
    s.erased++;
  };
  for (const slot of slots) {
    if (!s.blocks[s.open].includes(null)) nextBlock();
    for (const b of s.blocks) for (const p of b) if (p?.slot === slot) p.live = false;
    put(slot);
    s.written++;
  }
  return s;
}

/** Eight different slots, chosen by a fixed pseudo-random sequence, or the next eight in a row. */
export function batch(pattern: Pattern, n: number): number[] {
  if (pattern === "run") return Array.from({ length: BATCH }, (_, i) => (n * BATCH + i) % SLOTS);
  const out: number[] = [];
  let x = (n + 1) * 7919;
  while (out.length < BATCH) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    const slot = (x >>> 16) % SLOTS;
    if (!out.includes(slot)) out.push(slot);
  }
  return out;
}

export interface Device { batches: number; hdd: Hdd; ssd: Ssd }
export const newDevice = (): Device => ({ batches: 0, hdd: newHdd(), ssd: newSsd() });
export function save(d: Device, pattern: Pattern, times: number): Device {
  let out = d;
  for (let i = 0; i < times; i++) {
    const slots = batch(pattern, out.batches);
    out = { batches: out.batches + 1, hdd: hddWrite(out.hdd, slots), ssd: ssdWrite(out.ssd, slots) };
  }
  return out;
}
export const saved = (d: Device) => d.batches * BATCH;

// ------------------------------------------------------------------ part 2: RAID 5

export const DISKS = 4;
export const ROWS = 3;
/** The file, three blocks in each row. */
const TODAY = [[5, 9, 12], [3, 14, 6], [10, 1, 8]];
const LAST_NIGHT = [[5, 9, 12], [3, 14, 6], [10, 1, 2]];
export const xor = (xs: number[]) => xs.reduce((a, b) => a ^ b, 0);
export const parityDisk = (row: number) => DISKS - 1 - (row % DISKS);

export type Copy = "today" | "last-night" | "deleted";
export interface Raid { file: Copy; dead: number[]; survived: number; deletes: number; restored: number; lost: number; note: string }
export const newRaid = (): Raid => ({ file: "today", dead: [], survived: 0, deletes: 0, restored: 0, lost: 0, note: "" });

/** What is stored in each cell: rows of four, with the parity on a different disk in each row. */
export function layout(file: Copy): number[][] | null {
  if (file === "deleted") return null;
  return (file === "today" ? TODAY : LAST_NIGHT).map((data, row) => {
    const cells = [...data];
    cells.splice(parityDisk(row), 0, xor(data));
    return cells;
  });
}
/** Work out a cell from the other disks of its row. Works for exactly one missing disk. */
export function recover(r: Raid, row: number, disk: number): number | null {
  const all = layout(r.file);
  if (!all || r.dead.some((d) => d !== disk)) return null;
  return xor(all[row].filter((_, d) => d !== disk));
}
export const readable = (r: Raid) => r.file !== "deleted" && r.dead.length <= 1;

export interface State { pattern: Pattern; device: Device; best: Partial<Record<Pattern, Device>>; raid: Raid; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "pattern"; pattern: Pattern }
  | { type: "save"; times: number }
  | { type: "kill"; disk: number }
  | { type: "rebuild" }
  | { type: "delete" }
  | { type: "restore" }
  | { type: "reset" };

export const init = (): State => ({ pattern: "scattered", device: newDevice(), best: {}, raid: newRaid(), guess: null });
export const compared = (s: State) => (["scattered", "run"] as const).every((p) => s.best[p] && saved(s.best[p]) >= TARGET);

function raidStep(r: Raid, a: Action): Raid {
  switch (a.type) {
    case "kill": {
      if (r.dead.includes(a.disk)) return r;
      const dead = [...r.dead, a.disk].sort();
      if (r.file === "deleted") return { ...r, dead, note: "The file was already gone." };
      if (dead.length === 1) return { ...r, dead, survived: r.survived + 1, note: `Disk ${a.disk + 1} is dead and every block can still be read. Its blocks are worked out from the other three.` };
      return { ...r, dead, lost: r.lost + (dead.length === 2 ? 1 : 0), note: `${dead.length} disks are dead. One parity block for each row can replace one missing block, not two.` };
    }
    case "rebuild":
      if (r.file === "deleted") return { ...r, dead: r.dead.length <= 1 ? [] : r.dead, note: "The disks agree with each other: the file is gone. There is nothing to work out." };
      if (r.dead.length === 0) return { ...r, note: "No disk is missing, so there is nothing to rebuild." };
      if (r.dead.length > 1) return { ...r, note: "Not possible. Each row lacks two blocks. Only the backup is left." };
      return { ...r, dead: [], note: `A new disk ${r.dead[0] + 1} was filled. That took a read of all ${ROWS * (DISKS - 1)} blocks on the other three.` };
    case "delete":
      return r.file === "deleted" ? r : { ...r, file: "deleted", deletes: r.deletes + 1, note: "The script removed the file. The array carried that out on every disk, correctly and at once." };
    case "restore":
      return { ...r, file: "last-night", dead: [], restored: r.restored + 1, note: "The file is back as it was last night. The change made today is missing." };
    default: return r;
  }
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "pattern": return a.pattern === s.pattern ? s : { ...s, pattern: a.pattern, device: newDevice() };
    case "save": {
      const device = save(s.device, s.pattern, a.times);
      return { ...s, device, best: { ...s.best, [s.pattern]: device } };
    }
    case "reset": return init();
    default: return { ...s, raid: raidStep(s.raid, a) };
  }
}
