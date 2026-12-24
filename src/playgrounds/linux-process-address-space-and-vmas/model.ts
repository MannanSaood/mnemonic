// Purpose: after this, the reader can answer "VSZ says 41 GB on an 8 GB machine. Is that a
// problem?" and "The process died at address X. What went wrong?"
// Insight: an address space is a list of regions with permissions. Mapping adds a row and uses
// almost no memory; only touched pages do. A crash address either falls in no row, or in a row
// whose permissions forbid the access.
//
// The model: one quote service on an 8 GB machine. Sizes come from the addresses, in KB.
// Simplified: fixed addresses, no huge pages, no page tables in the totals, and the guard page is
// a row of its own (a guard made with madvise would not show up as one).

export const RAM_KB = 8 * 1024 * 1024;
export const LIMIT_KB = 4 * 1024 * 1024;
export const GB = 1024 * 1024;
export const LOOKUP_KB = 4000; // 1000 lookups, each on a page of its own, 4 KB per page

export type Guess = "full" | "none" | "refused";
export type CrashId = "null" | "readonly" | "overflow" | "freed";
export interface Region { id: string; start: number; end: number; perms: string; path: string; touched: number; anon: boolean }
export interface Crash { id: CrashId; label: string; addr: number; access: "read" | "write"; row: string | null; code: "SEGV_MAPERR" | "SEGV_ACCERR"; why: string }
export interface Answer { crash: CrashId; row: string | null; right: boolean }
export interface Event { id: number; ok: boolean; text: string; path: string[] }
export interface State {
  regions: Region[];
  buffers: number;
  lookups: number;
  prediction: Guess | null;
  crash: CrashId | null;
  answer: Answer | null;
  solved: CrashId[];
  events: Event[];
  nextEvent: number;
}
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "map" }
  | { type: "lookup" }
  | { type: "reserve" }
  | { type: "fill" }
  | { type: "crash"; id: CrashId }
  | { type: "pick"; row: string | null }
  | { type: "reset" };

const row = (id: string, start: number, end: number, perms: string, path: string, touched: number, anon = true): Region => ({ id, start, end, perms, path, touched, anon });
const START: Region[] = [
  row("code", 0x55d0a4200000, 0x55d0a4a00000, "r-xp", "/usr/local/bin/quotes", 5120, false),
  row("heap", 0x55d0a5f00000, 0x55d0e5f00000, "rw-p", "[heap]", 300 * 1024),
  row("guard", 0x7f1ac0000000, 0x7f1ac0001000, "---p", "", 0),
  row("tstack", 0x7f1ac0001000, 0x7f1ac0801000, "rw-p", "", 64),
  row("libc", 0x7f1ad0000000, 0x7f1ad0200000, "r-xp", "/usr/lib/libc.so.6", 1024, false),
  row("stack", 0x7ffc8a300000, 0x7ffc8a321000, "rw-p", "[stack]", 48),
];
const ARCHIVE = row("archive", 0x7f1000000000, 0x7f1a00000000, "r--s", "/data/prices.bin", 0, false);
export const MAX_BUFFERS = 5;

export const ROLE: Record<string, string> = {
  code: "program code", heap: "heap", guard: "guard page", tstack: "stack of thread 2", libc: "C library",
  stack: "main stack", archive: "price archive", buffers: "buffers",
};

export const CRASHES: Crash[] = [
  { id: "null", label: "Crash 1", addr: 0x18, access: "read", row: null, code: "SEGV_MAPERR",
    why: "Address 0x18 is far below the first row, so nothing is mapped there. An address this small is a field at offset 24 of a null pointer." },
  { id: "readonly", label: "Crash 2", addr: 0x7f1203a41c40, access: "write", row: "archive", code: "SEGV_ACCERR",
    why: "The address is inside the archive, so the pointer was fine. The row says r--s and the program tried to write." },
  { id: "overflow", label: "Crash 3", addr: 0x7f1ac0000ff8, access: "write", row: "guard", code: "SEGV_ACCERR",
    why: "The row has no permissions at all, and a thread's stack starts right above it. Thread 2 ran out of stack, usually from endless recursion." },
  { id: "freed", label: "Crash 4", addr: 0x7f1a9c002010, access: "read", row: null, code: "SEGV_MAPERR",
    why: "The address looks like the mappings around it, and no row holds it. Most likely the program kept a pointer into something it has unmapped." },
];

export function init(): State {
  return { regions: START, buffers: 0, lookups: 0, prediction: null, crash: null, answer: null, solved: [], events: [], nextEvent: 1 };
}

export const sizeKB = (r: Region) => (r.end - r.start) / 1024;
export const vsz = (s: State) => s.regions.reduce((n, r) => n + sizeKB(r), 0);
export const rss = (s: State) => s.regions.reduce((n, r) => n + r.touched, 0);
export const rssAnon = (s: State) => s.regions.reduce((n, r) => n + (r.anon ? r.touched : 0), 0);
export const has = (s: State, id: string) => s.regions.some((r) => r.id === id);
export const find = (s: State, addr: number) => s.regions.find((r) => addr >= r.start && addr < r.end) ?? null;
/** What the kernel does with an access: find the row, then check its permissions. */
export function access(s: State, addr: number, kind: "read" | "write"): "ok" | "SEGV_MAPERR" | "SEGV_ACCERR" {
  const r = find(s, addr);
  if (!r) return "SEGV_MAPERR";
  return r.perms.includes(kind === "read" ? "r" : "w") ? "ok" : "SEGV_ACCERR";
}
export const hex = (n: number) => n.toString(16);
export const fmt = (kb: number) => (kb >= GB ? `${(kb / GB).toFixed(1)} GB` : kb >= 1024 ? `${Math.round(kb / 1024)} MB` : `${kb} KB`);

function log(s: State, ok: boolean, text: string, path: string[]): State {
  return { ...s, events: [{ id: s.nextEvent, ok, text, path }, ...s.events].slice(0, 3), nextEvent: s.nextEvent + 1 };
}
const put = (s: State, r: Region): State => ({ ...s, regions: [...s.regions.filter((x) => x.id !== r.id), r].sort((a, b) => a.start - b.start) });
const withArchive = (s: State) => (has(s, "archive") ? s : put(s, ARCHIVE));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "map":
      if (has(s, "archive")) return s;
      return log(put(s, ARCHIVE), true, "The kernel added one row to the list. It read nothing from the file and used no page for it.", ["mmap(40 GB)", "new region", "0 pages"]);
    case "lookup": {
      const r = s.regions.find((x) => x.id === "archive");
      if (!r) return s;
      return log({ ...put(s, { ...r, touched: r.touched + LOOKUP_KB }), lookups: s.lookups + 1000 }, true, "1,000 lookups touched 1,000 different pages. Those pages are now in memory, 4 KB each.", ["read", "region found", "1,000 pages"]);
    }
    case "reserve": {
      if (s.buffers >= MAX_BUFFERS) return s;
      const old = s.regions.find((x) => x.id === "buffers");
      // Buffers sit directly below each other, so the kernel shows them as one merged row.
      const end = 0x7f1c40000000;
      const r = old ? { ...old, start: old.start - 0x40000000 } : row("buffers", end - 0x40000000, end, "rw-p", "", 0);
      return log({ ...put(s, r), buffers: s.buffers + 1 }, true, "malloc(1 GB) returned an address. The region grew by 1 GB and no page was used.", ["malloc(1 GB)", "mmap", "0 pages"]);
    }
    case "fill": {
      const r = s.regions.find((x) => x.id === "buffers");
      if (!r || r.touched >= sizeKB(r)) return s;
      const next = put(s, { ...r, touched: r.touched + GB });
      return log(next, rssAnon(next) <= LIMIT_KB, "Writing to every page of a 1 GB buffer gave each one real memory. This is the step that costs.", ["write", "262,144 pages", "+1 GB"]);
    }
    case "crash": return { ...withArchive(s), crash: a.id, answer: null };
    case "pick": {
      if (!s.crash || s.answer) return s;
      const c = CRASHES.find((x) => x.id === s.crash)!;
      const right = c.row === a.row;
      return { ...s, answer: { crash: c.id, row: a.row, right }, solved: right && !s.solved.includes(c.id) ? [...s.solved, c.id] : s.solved };
    }
  }
}
