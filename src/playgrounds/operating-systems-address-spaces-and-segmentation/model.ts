// Purpose: after this, the reader can answer "Enough memory is free, so why can't this start,
// and what does paging change?"
// Insight: base and bounds isolates processes but pays for the empty middle of each address
// space. Segments skip the middle and leave holes of odd sizes between them. Equal-sized pages
// fit any hole, which is why paging exists.
//
// The same starts and exits run on three memories of 64 KB. All sizes are in KB.

export const MEM = 64;
export const OS = 4;
export const SPACE = 16;
export const PAGE = 2;

export type Scheme = "base" | "seg" | "page";
export const SCHEMES: Scheme[] = ["base", "seg", "page"];
export const SCHEME_LABEL: Record<Scheme, string> = { base: "Base and bounds", seg: "Segments", page: "Pages of 2 KB" };
export type Kind = "api" | "cache" | "cron";
export type Part = "code" | "heap" | "stack";
export const PARTS: Part[] = ["code", "heap", "stack"];
export const KINDS: Record<Kind, { label: string; size: Record<Part, number> }> = {
  api: { label: "API worker", size: { code: 2, heap: 6, stack: 2 } },
  cache: { label: "Cache", size: { code: 2, heap: 10, stack: 2 } },
  cron: { label: "Cron job", size: { code: 2, heap: 2, stack: 1 } },
};
export const used = (k: Kind) => PARTS.reduce((n, p) => n + KINDS[k].size[p], 0);

/** A piece of physical memory. `v` is where it sits in the process's own address space. */
export interface Piece { part: Part | "all"; at: number; size: number; v: number; waste: number }
export interface Proc { pid: number; kind: Kind }
export interface Memory { procs: Record<number, Piece[]>; refused: number[] }

const partStart = (k: Kind, p: Part) => (p === "code" ? 0 : p === "heap" ? KINDS[k].size.code : SPACE - KINDS[k].size.stack);

export interface Hole { at: number; size: number }
export function holes(m: Memory): Hole[] {
  const pieces = Object.values(m.procs).flat().sort((a, b) => a.at - b.at);
  const out: Hole[] = [];
  let at = OS;
  for (const p of pieces) {
    if (p.at > at) out.push({ at, size: p.at - at });
    at = p.at + p.size;
  }
  if (at < MEM) out.push({ at, size: MEM - at });
  return out;
}
export const free = (m: Memory) => holes(m).reduce((n, h) => n + h.size, 0);
export const largest = (m: Memory) => holes(m).reduce((n, h) => Math.max(n, h.size), 0);
/** Memory given to processes that they do not use. */
export const waste = (m: Memory) => Object.values(m.procs).flat().reduce((n, p) => n + p.waste, 0);

/** First fit for each piece, all or nothing. */
export function place(m: Memory, kind: Kind, scheme: Scheme): Piece[] | null {
  const size = KINDS[kind].size;
  const want: Omit<Piece, "at">[] =
    scheme === "base" ? [{ part: "all", size: SPACE, v: 0, waste: SPACE - used(kind) }]
    : scheme === "seg" ? PARTS.map((p) => ({ part: p, size: size[p], v: partStart(kind, p), waste: 0 }))
    : PARTS.flatMap((p) => {
      const pages = Math.ceil(size[p] / PAGE);
      const first = p === "stack" ? SPACE - pages * PAGE : partStart(kind, p);
      return Array.from({ length: pages }, (_, i) => ({ part: p, size: PAGE, v: first + i * PAGE, waste: i === pages - 1 ? pages * PAGE - size[p] : 0 }));
    });
  const gaps = holes(m).map((h) => ({ ...h }));
  const out: Piece[] = [];
  for (const w of want) {
    // frames are aligned, and every piece in the paged memory is a frame, so any hole fits
    const h = gaps.find((g) => g.size >= w.size);
    if (!h) return null;
    out.push({ ...w, at: h.at });
    h.at += w.size;
    h.size -= w.size;
  }
  return out;
}

/** Slide every piece down so all the free memory is one hole. Returns the KB copied. */
export function compact(m: Memory): { memory: Memory; copied: number } {
  const all = Object.entries(m.procs).flatMap(([pid, ps]) => ps.map((p, i) => ({ pid: Number(pid), i, p }))).sort((a, b) => a.p.at - b.p.at);
  const procs: Record<number, Piece[]> = Object.fromEntries(Object.entries(m.procs).map(([pid, ps]) => [pid, [...ps]]));
  let at = OS, copied = 0;
  for (const { pid, i, p } of all) {
    if (p.at !== at) copied += p.size;
    procs[pid][i] = { ...p, at };
    at += p.size;
  }
  return { memory: { ...m, procs }, copied };
}

export interface Translation { ok: boolean; physical: number | null; text: string }

/** Translate a virtual byte address for one process. */
export function translate(scheme: Scheme, pieces: Piece[], va: number): Translation {
  const kb = va / 1024;
  if (scheme === "base") {
    const base = pieces[0].at * 1024;
    if (va >= SPACE * 1024) return { ok: false, physical: null, text: `${va} is not below the bound of ${SPACE * 1024}. Fault.` };
    return { ok: true, physical: base + va, text: `base ${base} + ${va} = ${base + va}` };
  }
  const p = pieces.find((x) => kb >= x.v && kb < x.v + x.size);
  if (!p) return { ok: false, physical: null, text: scheme === "seg" ? "No segment covers this address. Fault." : `Page ${Math.floor(kb / PAGE)} is not mapped. Fault.` };
  const offset = va - p.v * 1024, base = p.at * 1024;
  return {
    ok: true, physical: base + offset,
    text: scheme === "seg" ? `${p.part} segment: base ${base} + offset ${offset} = ${base + offset}` : `page ${p.v / PAGE} is in frame ${p.at / PAGE}: ${base} + offset ${offset} = ${base + offset}`,
  };
}

export interface Attempt { pid: number; kind: Kind; got: Record<Scheme, boolean>; segFree: number; segLargest: number }
export interface State {
  procs: Proc[]; next: number; mem: Record<Scheme, Memory>; last: Attempt | null; stuck: Attempt | null;
  copied: number; selected: number | null; va: number; guess: Guess | null; note: string;
}
export type Guess = "yes" | "split" | "no";
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "start"; kind: Kind }
  | { type: "exit"; pid: number }
  | { type: "script" }
  | { type: "compact" }
  | { type: "select"; pid: number }
  | { type: "address"; va: number }
  | { type: "reset" };

const empty = (): Memory => ({ procs: {}, refused: [] });
export function init(): State {
  return { procs: [], next: 1, mem: { base: empty(), seg: empty(), page: empty() }, last: null, stuck: null, copied: 0, selected: null, va: 3072, guess: null, note: "" };
}

function startOne(s: State, kind: Kind): State {
  const pid = s.next;
  const got = { base: false, seg: false, page: false };
  const mem = { ...s.mem };
  for (const k of SCHEMES) {
    const pieces = place(mem[k], kind, k);
    got[k] = pieces !== null;
    mem[k] = pieces ? { ...mem[k], procs: { ...mem[k].procs, [pid]: pieces } } : { ...mem[k], refused: [...mem[k].refused, pid] };
  }
  const last: Attempt = { pid, kind, got, segFree: free(s.mem.seg), segLargest: largest(s.mem.seg) };
  const stuck = !got.seg && last.segFree >= used(kind) ? last : s.stuck;
  const anywhere = got.base || got.seg || got.page;
  const failed = SCHEMES.filter((k) => !got[k]).map((k) => SCHEME_LABEL[k].toLowerCase());
  const note = failed.length === 0 ? `P${pid} started in all three memories.` : `P${pid} was refused by ${failed.join(" and ")}.`;
  return { ...s, procs: anywhere ? [...s.procs, { pid, kind }] : s.procs, next: pid + 1, mem, last, stuck, note, selected: s.selected ?? (anywhere ? pid : null) };
}

function exitOne(s: State, pid: number): State {
  const mem = { ...s.mem };
  for (const k of SCHEMES) {
    const procs = { ...mem[k].procs };
    delete procs[pid];
    mem[k] = { procs, refused: mem[k].refused.filter((p) => p !== pid) };
  }
  const procs = s.procs.filter((p) => p.pid !== pid);
  return { ...s, mem, procs, selected: s.selected === pid ? procs[0]?.pid ?? null : s.selected, last: null, note: `P${pid} exited and gave its memory back.` };
}

/** Seven starts, then the three cron jobs exit. */
export const SCRIPT: Kind[] = ["api", "cron", "api", "cron", "api", "cron", "api"];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "start": return startOne(s, a.kind);
    case "exit": return exitOne(s, a.pid);
    case "script": {
      let r: State = SCRIPT.reduce(startOne, { ...init(), guess: s.guess, va: s.va });
      for (const p of r.procs.filter((x) => x.kind === "cron")) r = exitOne(r, p.pid);
      return { ...r, note: "Four API workers and three cron jobs started, and the cron jobs have finished." };
    }
    case "compact": {
      const c = compact(s.mem.seg);
      return { ...s, mem: { ...s.mem, seg: c.memory }, copied: s.copied + c.copied, last: null, note: c.copied ? `The kernel paused every process it moved and copied ${c.copied} KB.` : "There was nothing to move." };
    }
    case "select": return { ...s, selected: a.pid };
    case "address": return { ...s, va: Math.max(0, Math.min(SPACE * 1024 - 1, a.va)) };
    case "reset": return init();
  }
}
