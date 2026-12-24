// Purpose: after this, the reader can answer "Two workers map the same file and count in it. Why
// does each see only its own numbers, and why does the file never change?" and "Where did the
// system calls go?"
// Insight: a mapping connects memory to the kernel's cached pages of the file. With MAP_SHARED both
// workers write to those pages, so there is one count. With MAP_PRIVATE the first write to a page
// makes a private copy. Either way a page costs a fault or two when first used, and no system call
// per request.
//
// The model: one quota page per customer, two workers, and the same traffic replayed through either
// kind of mapping. A request reads the count, and adds one if the plan allows it. Rules follow
// mmap(2) and the kernel's fault handling on a file system that writes to a disk. Simplified: no
// readahead, no mapping of neighbouring pages, and the kernel writes back only when you ask.

export const CUSTOMERS = ["acme", "birch", "cobalt"] as const;
export const LIMIT = 5;
export const WORKERS = ["A", "B"] as const;
export type Mode = "private" | "shared";
export type Guess = "5" | "10" | "0";
export type Move =
  | { type: "request"; worker: number; page: number }
  | { type: "restart"; worker: number }
  | { type: "writeback" }
  | { type: "truncate" };
/** "ro": the cached page, write-protected. "rw": the cached page. "copy": a private copy. */
export type Pte = { kind: "ro" | "rw" } | { kind: "copy"; count: number };
export interface Worker { ptes: (Pte | null)[]; allowed: number; dead: boolean }
export interface Page { cached: boolean; count: number; dirty: boolean; disk: number }
export interface Entry { id: number; ok: boolean; text: string; path: string[] }
export interface World { workers: Worker[]; pages: Page[]; filePages: number; mmapCalls: number; major: number; minor: number; copies: number; allowed: number[]; refused: number; entries: Entry[] }
export interface State { moves: Move[]; mode: Mode; prediction: Guess | null; revealed: boolean; seen: Mode[] }
export type Action = Move | { type: "burst" } | { type: "mode"; value: Mode } | { type: "predict"; value: Guess } | { type: "reset" };

export const MAX_MOVES = 200;
export const init = (): State => ({ moves: [], mode: "private", prediction: null, revealed: false, seen: [] });
const freshWorker = (): Worker => ({ ptes: CUSTOMERS.map(() => null), allowed: 0, dead: false });

/** What this worker reads for a customer, or null while the page is not mapped yet. */
export const sees = (w: World, worker: number, page: number): number | null => {
  const p = w.workers[worker].ptes[page];
  return p ? (p.kind === "copy" ? p.count : w.pages[page].count) : null;
};
/** What read() returns: the cached page, or the disk's version if the page is not cached. */
export const fileSays = (w: World, page: number) => (w.pages[page].cached ? w.pages[page].count : w.pages[page].disk);

function request(w: World, i: number, page: number, mode: Mode): Omit<Entry, "id"> {
  const worker = w.workers[i], p = w.pages[page], name = `worker ${WORKERS[i]}`, who = CUSTOMERS[page];
  if (page >= w.filePages) {
    worker.dead = true;
    worker.ptes = worker.ptes.map(() => null);
    return { ok: false, text: `The file ends before ${who}'s page. The kernel sends SIGBUS and worker ${WORKERS[i]} dies.`, path: [name, "touch the page", "SIGBUS"] };
  }
  const path = [name];
  if (!worker.ptes[page]) {
    if (p.cached) { w.minor++; path.push("minor fault: page is cached"); }
    else { w.major++; path.push("major fault: read the disk"); p.cached = true; p.count = p.disk; }
    worker.ptes[page] = { kind: "ro" };
  }
  const count = sees(w, i, page)!;
  if (count >= LIMIT) {
    w.refused++;
    return { ok: true, text: `${who} is refused. Worker ${WORKERS[i]} reads ${count} of ${LIMIT}.`, path: [...path, `read ${count}`, "refuse"] };
  }
  const pte = worker.ptes[page]!;
  if (pte.kind === "ro") {
    w.minor++;
    if (mode === "private") { w.copies++; worker.ptes[page] = { kind: "copy", count }; path.push("write fault: copy the page"); }
    else { worker.ptes[page] = { kind: "rw" }; path.push("write fault: mark it dirty"); }
  }
  const now = worker.ptes[page]!;
  if (now.kind === "copy") now.count++;
  else { p.count++; p.dirty = true; }
  worker.allowed++;
  w.allowed[page]++;
  const over = w.allowed[page] > LIMIT;
  return { ok: !over, text: over ? `${who} is allowed again. That is ${w.allowed[page]} requests on a plan of ${LIMIT}.` : `${who} is allowed. Worker ${WORKERS[i]} now counts ${count + 1}.`, path: [...path, `count ${count + 1}`] };
}

export function replay(moves: Move[], mode: Mode): World {
  const w: World = {
    workers: WORKERS.map(freshWorker),
    pages: CUSTOMERS.map(() => ({ cached: false, count: 0, dirty: false, disk: 0 })),
    filePages: CUSTOMERS.length, mmapCalls: WORKERS.length, major: 0, minor: 0, copies: 0, allowed: CUSTOMERS.map(() => 0), refused: 0, entries: [],
  };
  const add = (e: Omit<Entry, "id">) => w.entries.unshift({ id: w.entries.length + 1, ...e });
  for (const m of moves) {
    if (m.type === "request") { if (!w.workers[m.worker].dead) add(request(w, m.worker, m.page, mode)); }
    else if (m.type === "restart") {
      const lost = w.workers[m.worker].ptes.some((p) => p?.kind === "copy");
      w.workers[m.worker] = freshWorker();
      w.mmapCalls++;
      add({ ok: !lost, text: lost ? `Worker ${WORKERS[m.worker]} maps the file again. Its private counts are gone.` : `Worker ${WORKERS[m.worker]} maps the file again and nothing is lost. The counts live in the file's pages.`, path: ["restart", "mmap"] });
    } else if (m.type === "writeback") {
      const dirty = w.pages.filter((p) => p.dirty).length;
      w.pages.forEach((p) => { if (p.dirty) { p.disk = p.count; p.dirty = false; } });
      // Shared pages are write-protected again, so that the kernel notices the next write.
      if (dirty) w.workers.forEach((x) => { x.ptes = x.ptes.map((p) => (p?.kind === "rw" ? { kind: "ro" } : p)); });
      add({ ok: true, text: dirty ? `${dirty} changed page${dirty > 1 ? "s" : ""} written to the disk. The next write to such a page faults once more.` : "No page of the file has changed, so there is nothing to write.", path: ["kernel", dirty ? "write to disk" : "nothing dirty"] });
    } else {
      w.filePages = 1;
      w.pages = w.pages.map((p, i) => (i === 0 ? p : { cached: false, count: 0, dirty: false, disk: 0 }));
      w.workers.forEach((x) => { x.ptes = x.ptes.map((p, i) => (i === 0 ? p : null)); });
      add({ ok: false, text: "The file now has one page. The mappings still cover three. Nothing has failed yet.", path: ["another program", "truncate"] });
    }
  }
  w.entries = w.entries.slice(0, 4);
  return w;
}

/** System calls the same requests need with pread and pwrite: one to read, one more to count. */
export const callsWithRead = (w: World) => w.refused + 2 * w.allowed.reduce((a, b) => a + b, 0);
/** The most requests one customer got. */
export const most = (w: World) => Math.max(...w.allowed);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "mode": return { ...s, mode: a.value, seen: s.moves.length && !s.seen.includes(a.value) ? [...s.seen, a.value] : s.seen };
    case "burst": {
      if (s.moves.length + 2 * LIMIT > MAX_MOVES) return s;
      const ten: Move[] = Array.from({ length: 2 * LIMIT }, (_, i) => ({ type: "request", worker: i % 2, page: 0 }));
      return { ...s, moves: [...s.moves, ...ten], revealed: true, seen: s.seen.includes(s.mode) ? s.seen : [...s.seen, s.mode] };
    }
    default: {
      const w = replay(s.moves, s.mode);
      if (s.moves.length >= MAX_MOVES || (a.type === "request" && w.workers[a.worker].dead) || (a.type === "truncate" && w.filePages === 1)) return s;
      return { ...s, moves: [...s.moves, a], seen: s.seen.includes(s.mode) ? s.seen : [...s.seen, s.mode] };
    }
  }
}
