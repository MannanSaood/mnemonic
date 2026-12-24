// Purpose: after this, the reader can answer "Why did the same number of checks get slower
// when the table grew, and what brings the speed back?"
// Insight: every access needs a translation. The TLB holds a few of them, so it reaches
// (entries x page size) bytes. Inside that reach a translation is free. Outside it, the order
// of the accesses and the page size decide how many page-table walks you pay for.

export const BLOCK = 4096;          // the table is drawn in blocks of 4 KB
export const RECORDS = 8;           // records of 512 bytes in each block
export const ENTRIES = 4;           // TLB entries
export const WALK = 4;              // memory reads for one walk
export const CHECKS = 48;

export type Size = "small" | "big";
export type Order = "signin" | "sorted";
export type Page = "4" | "16";
export interface Setup { size: Size; order: Order; page: Page }
export const BLOCKS: Record<Size, number> = { small: 4, big: 16 };
export const pageBytes = (p: Page) => Number(p) * 1024;
export const reach = (p: Page) => (ENTRIES * pageBytes(p)) / 1024;
export const key = (s: Setup) => `${s.size}-${s.order}-${s.page}`;

/** 48 accounts to check, in the order they signed in. The big table spreads the same checks over 16 blocks. */
export function batch(size: Size, order: Order): number[] {
  const out: number[] = [];
  let x = 11;
  for (let i = 0; i < CHECKS; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const block = (x >> 16) % BLOCKS[size];
    out.push(block * BLOCK + ((i * 5) % RECORDS) * 512 + 8);
  }
  return order === "sorted" ? out.sort((a, b) => a - b) : out;
}

/** Any page can live in any frame; this is just a fixed shuffle. */
export const frameOf = (page: number) => (page * 7 + 5) % 16;

export interface Access { va: number; page: number; offset: number; frame: number; hit: boolean; evicted: number | null; reads: number }

/** One access: look in the TLB (least recently used first in the list), walk on a miss. */
export function access(tlb: number[], va: number, p: Page): { tlb: number[]; access: Access } {
  const page = Math.floor(va / pageBytes(p));
  const hit = tlb.includes(page);
  const rest = tlb.filter((e) => e !== page);
  const evicted = !hit && rest.length === ENTRIES ? rest[0] : null;
  const next = [...(evicted === null ? rest : rest.slice(1)), page];
  return { tlb: next, access: { va, page, offset: va % pageBytes(p), frame: frameOf(page), hit, evicted, reads: hit ? 1 : 1 + WALK } };
}

export type Guess = "four" | "sixteen" | "most";
export interface State extends Setup {
  tlb: number[]; done: boolean[]; last: Access | null; touched: number;
  runs: { setup: Setup; walks: number }[]; guess: Guess | null;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; setup: Partial<Setup> }
  | { type: "next" }
  | { type: "run" }
  | { type: "touch"; block: number }
  | { type: "reset" };

export const init = (): State => ({ size: "small", order: "signin", page: "4", tlb: [], done: [], last: null, touched: 0, runs: [], guess: null });

export const walks = (s: State) => s.done.filter((hit) => !hit).length;
export const result = (s: State, setup: Setup) => s.runs.find((r) => key(r.setup) === key(setup))?.walks ?? null;
export const BIG: Setup = { size: "big", order: "signin", page: "4" };

function next(s: State): State {
  if (s.done.length >= CHECKS) return s;
  const r = access(s.tlb, batch(s.size, s.order)[s.done.length], s.page);
  const t = { ...s, tlb: r.tlb, last: r.access, done: [...s.done, r.access.hit] };
  if (t.done.length < CHECKS) return t;
  const setup: Setup = { size: s.size, order: s.order, page: s.page };
  return { ...t, runs: [...s.runs.filter((x) => key(x.setup) !== key(setup)), { setup, walks: walks(t) }] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "set": return { ...s, ...a.setup, tlb: [], done: [], last: null, touched: 0 };
    case "next": return next(s.touched ? { ...s, tlb: [], done: [], touched: 0 } : s);
    case "run": {
      let t: State = s.touched || s.done.length >= CHECKS ? { ...s, tlb: [], done: [], touched: 0 } : s;
      while (t.done.length < CHECKS) t = next(t);
      return t;
    }
    case "touch": {
      if (a.block < 0 || a.block >= BLOCKS[s.size]) return s;
      // touching by hand starts from the TLB as it is, and drops the unfinished batch
      const r = access(s.tlb, a.block * BLOCK + (s.touched % RECORDS) * 512 + 8, s.page);
      return { ...s, tlb: r.tlb, last: r.access, done: [], touched: s.touched + 1 };
    }
    case "reset": return init();
  }
}
