// Count the walks: a sweep reads one 64-byte header per session. The headers stay in the cache,
// and the sweep still waits, because each header sits on a page of its own.
//
// After this, the reader can answer: how does the CPU turn an address into a place in memory, and
// why can data that fits in the cache still be slow to reach?
//
// The model translates 48-bit x86-64 addresses for real: four 9-bit indexes and a 12-bit offset
// (three indexes and a 21-bit offset for a 2 MB page).
//   TLB: 8 entries, the least recently used one leaves first.
//   Upper levels: the CPU remembers the way to the last-level tables it used, so a walk usually
//   reads only the last level. Without that memory it reads every level.
//   Data cache: big enough for all headers, so a header read before is always a cache hit.
// Real TLBs have two levels and far more entries. The page-table entries come from the data
// caches too, so one read here is not always a trip to RAM.
// Plain state + a pure step function, so it can be tested without a browser.

export type Layout = "beside" | "together";
export type Page = "4k" | "2m";
export type Count = 8 | 16;
export const TLB_ENTRIES = 8;
export const UPPER_ENTRIES = 4;
export const HEADER = 64;
export const BUFFER = 4096;
export const BASE = 0x7f2a4c600000; // starts a 2 MB region
export const LEVELS = ["Level 4", "Level 3", "Level 2", "Level 1"];

export interface Setup { layout: Layout; page: Page; sessions: Count }
export const key = (s: Setup) => `${s.layout}-${s.page}-${s.sessions}`;
export const pageBytes = (p: Page) => (p === "4k" ? 4096 : 2 * 1024 * 1024);
export const address = (layout: Layout, i: number) => BASE + i * (layout === "beside" ? HEADER + BUFFER : HEADER);

/** Split an address into one 9-bit index per level and the offset inside the page. */
export function split(addr: number, page: Page): { index: number[]; offset: number } {
  const shifts = page === "4k" ? [39, 30, 21, 12] : [39, 30, 21];
  return { index: shifts.map((s) => Math.floor(addr / 2 ** s) % 512), offset: addr % pageBytes(page) };
}

export interface Access { session: number; addr: number; index: number[]; offset: number; tlbHit: boolean; levelsRead: number[]; cached: boolean; evicted: number | null }
export interface Tally { reads: number; walks: number; tableReads: number; fromMemory: number }
export interface State extends Setup {
  /** Page numbers, most recently used first. */
  tlb: number[];
  /** Regions whose last-level table the CPU still knows, most recent first. */
  upper: number[];
  cached: number[];
  sweeps: number;
  tally: Tally;
  last: Access | null;
  prediction: string | null;
  /** The latest sweep after the first, per setup. */
  results: Record<string, Tally>;
}
export type Action =
  | { type: "layout"; value: Layout }
  | { type: "page"; value: Page }
  | { type: "sessions"; value: Count }
  | { type: "touch"; session: number }
  | { type: "sweep" }
  | { type: "predict"; value: string }
  | { type: "reset" };

const zero = (): Tally => ({ reads: 0, walks: 0, tableReads: 0, fromMemory: 0 });
const cold = () => ({ tlb: [] as number[], upper: [] as number[], cached: [] as number[], sweeps: 0, tally: zero(), last: null });
export const init = (): State => ({ layout: "beside", page: "4k", sessions: 16, ...cold(), prediction: null, results: {} });

export function touch(st: State, session: number): State {
  const addr = address(st.layout, session);
  const { index, offset } = split(addr, st.page);
  const page = Math.floor(addr / pageBytes(st.page));
  const tlbHit = st.tlb.includes(page);
  let levelsRead: number[] = [], upper = st.upper, evicted: number | null = null;
  if (!tlbHit) {
    const region = Math.floor(addr / 2 ** (st.page === "4k" ? 21 : 30));
    const all = index.map((_, i) => i);
    levelsRead = upper.includes(region) ? all.slice(-1) : all;
    upper = [region, ...upper.filter((r) => r !== region)].slice(0, UPPER_ENTRIES);
    if (st.tlb.length === TLB_ENTRIES) evicted = st.tlb[TLB_ENTRIES - 1];
  }
  const tlb = [page, ...st.tlb.filter((p) => p !== page)].slice(0, TLB_ENTRIES);
  const cached = st.cached.includes(session);
  return {
    ...st, tlb, upper,
    cached: cached ? st.cached : [...st.cached, session],
    last: { session, addr, index, offset, tlbHit, levelsRead, cached, evicted },
    tally: {
      reads: st.tally.reads + 1,
      walks: st.tally.walks + (tlbHit ? 0 : 1),
      tableReads: st.tally.tableReads + levelsRead.length,
      fromMemory: st.tally.fromMemory + (cached ? 0 : 1),
    },
  };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "layout": return { ...st, ...cold(), layout: a.value };
    case "page": return { ...st, ...cold(), page: a.value };
    case "sessions": return { ...st, ...cold(), sessions: a.value };
    case "touch": return a.session < 0 || a.session >= st.sessions ? st : touch(st, a.session);
    case "sweep": {
      let s: State = { ...st, tally: zero() };
      for (let i = 0; i < st.sessions; i++) s = touch(s, i);
      const sweeps = st.sweeps + 1;
      return { ...s, sweeps, results: sweeps > 1 ? { ...st.results, [key(st)]: s.tally } : st.results };
    }
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}
