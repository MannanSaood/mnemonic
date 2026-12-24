// One export, two ways to read the table: through the index, and with a sequential scan.
//
// After this, the reader can answer: why does an export slow down queries that never touch the
// exported table, and why does the same export as a sequential scan not do it? (Each page read
// through the index takes a buffer from the common pool, and the clock hand takes pages from
// everyone else. A large sequential scan gets a small ring of buffers and reuses those, because
// the database knows that it will need each page once.)
//
// The rules follow PostgreSQL's buffer manager, at a small scale. A use adds 1 to a page's count,
// up to 5. To find a victim, the clock hand goes round, takes 1 off each count it passes, and
// stops at a page with count 0. A page starts with count 1. The ring first fills with buffers
// from the clock, then reuses its oldest buffer, unless other queries used that page in between.
// Sizes: 32 or 64 buffers, a table of 160 pages, a ring of 4. A real pool has thousands to
// millions of buffers. Pins, dirty pages, and the operating system's cache are left out.

export type Side = "index" | "seq";
export type Traffic = "busy" | "quiet";
export type Guess = "all" | "few" | "none";
export const SIDES: Side[] = ["index", "seq"];
export const TABLE = 160, RING = 4, MAX_USE = 5;
/** Pages that customer queries use. The first HOT get two of every three uses. */
export const APP = 24, HOT = 6;
/** Uses of customer pages for every 4 pages that the export reads. */
export const USES: Record<Traffic, number> = { busy: 16, quiet: 2 };

export interface Frame { page: number; app: boolean; use: number; ring: boolean }
export interface Pool {
  frames: (Frame | null)[];
  hand: number;
  ring: number[];
  ringAt: number;
  /** Customer uses since the export began, and how many had to read the disk. */
  uses: number;
  misses: number;
}
export interface State {
  buffers: 32 | 64;
  traffic: Traffic;
  scanned: number;
  /** Position in the fixed sequence of customer page uses, the same for both sides. */
  clock: number;
  pools: Record<Side, Pool>;
  guess: Guess | null;
  revealed: boolean;
  runs: { buffers: number; traffic: Traffic; index: number; seq: number }[];
}

/** The n-th customer use. Fixed, so both sides see the same requests. */
export function appPage(n: number): number {
  const h = Math.imul(n + 7, 2654435761) >>> 0;
  return n % 3 < 2 ? (h >>> 8) % HOT : HOT + ((h >>> 8) % (APP - HOT));
}

function sweep(p: Pool): number {
  for (;;) {
    const at = p.hand;
    p.hand = (p.hand + 1) % p.frames.length;
    const f = p.frames[at];
    if (!f || f.use === 0) return at;
    f.use--;
  }
}

function useApp(p: Pool, page: number) {
  p.uses++;
  const hit = p.frames.find((f) => f?.app && f.page === page);
  if (hit) { hit.use = Math.min(MAX_USE, hit.use + 1); return; }
  p.misses++;
  p.frames[sweep(p)] = { page, app: true, use: 1, ring: false };
}

function readScan(p: Pool, page: number, side: Side) {
  let at: number;
  if (side === "seq") {
    const mine = p.ring[p.ringAt], f = mine === undefined ? null : p.frames[mine];
    at = f?.ring && f.use <= 1 ? mine : sweep(p);
    p.ring[p.ringAt] = at;
    p.ringAt = (p.ringAt + 1) % RING;
  } else at = sweep(p);
  p.frames[at] = { page, app: false, use: 1, ring: side === "seq" };
}

const copy = (p: Pool): Pool => ({ ...p, ring: [...p.ring], frames: p.frames.map((f) => f && { ...f }) });
export const appInMemory = (p: Pool) => p.frames.filter((f) => f?.app).length;
export const scanInMemory = (p: Pool) => p.frames.filter((f) => f && !f.app).length;

function warm(buffers: 32 | 64, traffic: Traffic): Pick<State, "pools" | "clock" | "scanned"> {
  const p: Pool = { frames: Array(buffers).fill(null), hand: 0, ring: [], ringAt: 0, uses: 0, misses: 0 };
  for (let i = 0; i < APP; i++) p.frames[i] = { page: i, app: true, use: i < HOT ? MAX_USE : 2, ring: false };
  p.hand = APP;
  return { pools: { index: p, seq: copy(p) }, clock: 0, scanned: 0 };
}

export const init = (): State => ({ buffers: 32, traffic: "quiet", ...warm(32, "quiet"), guess: null, revealed: false, runs: [] });

export type Action =
  | { type: "guess"; guess: Guess } | { type: "read"; pages: number }
  | { type: "traffic"; traffic: Traffic } | { type: "buffers"; buffers: 32 | 64 }
  | { type: "again" } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "read": {
      if (s.scanned >= TABLE) return s;
      const pools = { index: copy(s.pools.index), seq: copy(s.pools.seq) };
      let { scanned, clock } = s;
      const gap = 4 / USES[s.traffic]; // pages read per customer use
      for (const end = Math.min(TABLE, scanned + a.pages); scanned < end; ) {
        for (const side of SIDES) readScan(pools[side], scanned, side);
        scanned++;
        while (clock < scanned / gap) {
          for (const side of SIDES) useApp(pools[side], appPage(clock));
          clock++;
        }
      }
      const done = scanned >= TABLE;
      return {
        ...s, pools, scanned, clock, revealed: s.revealed || done,
        runs: done ? [...s.runs, { buffers: s.buffers, traffic: s.traffic, index: pools.index.misses, seq: pools.seq.misses }] : s.runs,
      };
    }
    // the prediction is about the first run, so the settings open up after it
    case "traffic": return !s.revealed || a.traffic === s.traffic ? s : { ...s, traffic: a.traffic, ...warm(s.buffers, a.traffic) };
    case "buffers": return !s.revealed || a.buffers === s.buffers ? s : { ...s, buffers: a.buffers, ...warm(a.buffers, s.traffic) };
    case "again": return { ...s, ...warm(s.buffers, s.traffic) };
    case "reset": return init();
  }
}

export function summary(s: State): string | null {
  const r = s.runs[s.runs.length - 1];
  if (!r) return null;
  const parts = [`Your export read the same ${TABLE} pages both ways. Through the index it made customer queries go to disk ${r.index} times, with a sequential scan ${r.seq} times.`];
  const small = s.runs.find((x) => x.buffers === 32 && x.traffic === r.traffic), big = s.runs.find((x) => x.buffers === 64 && x.traffic === r.traffic);
  if (small && big) parts.push(`Twice the memory changed the index run from ${small.index} to ${big.index} and did not make it safe: a longer export fills any pool.`);
  return parts.join(" ");
}
