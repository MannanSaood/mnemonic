// Purpose: after this, the reader can answer "Plenty of memory is free, so why is this request
// refused, and what can the allocator do about it?"
// Insight: an allocator cuts memory into pieces, and a request needs one piece that is big
// enough. Joining neighbours undoes the cuts, except where a live block sits in between. Size
// classes waste space inside each block, and in return blocks that stay cannot spoil the
// space that other sizes need.
//
// The reader's requests are kept as a list, so every allocator can be given exactly the same
// ones. All sizes are in KB.

export const HEAP = 64;
export const PAGE = 16;
export const CLASSES = [4, 8, 16];
export const SIZES = [3, 6, 12] as const;

export type Version = "cut" | "join" | "classes";
export const VERSIONS: Version[] = ["cut", "join", "classes"];
export const VERSION_LABEL: Record<Version, string> = { cut: "Cut only", join: "Cut and join", classes: "Size classes" };
export type Op = { alloc: number; id: number } | { free: number };
export interface Piece { at: number; size: number; id: number | null; want: number }
export interface Heap { pieces: Piece[]; refused: number[] }

const empty = (at: number, size: number): Piece => ({ at, size, id: null, want: 0 });

/** Put an id in piece i, and cut off what is left over. */
function place(pieces: Piece[], i: number, take: number, id: number, want: number): Piece[] {
  const p = pieces[i], rest = p.size - take;
  return [...pieces.slice(0, i), { at: p.at, size: take, id, want }, ...(rest ? [empty(p.at + take, rest)] : []), ...pieces.slice(i + 1)];
}

function join(pieces: Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const p of pieces) {
    const last = out[out.length - 1];
    if (last && last.id === null && p.id === null) out[out.length - 1] = empty(last.at, last.size + p.size);
    else out.push(p);
  }
  return out;
}

export const classOf = (want: number) => CLASSES.find((c) => c >= want)!;
const pageOf = (p: Piece) => Math.floor(p.at / PAGE);

function allocate(v: Version, h: Heap, want: number, id: number): Heap {
  if (v !== "classes") {
    const i = h.pieces.findIndex((p) => p.id === null && p.size >= want); // first fit
    return i < 0 ? { ...h, refused: [...h.refused, id] } : { ...h, pieces: place(h.pieces, i, want, id, want) };
  }
  const cls = classOf(want);
  // A free slot of this class first. A page with no live block is one piece of PAGE, so it is cut into slots.
  let i = h.pieces.findIndex((p) => p.id === null && p.size === cls && cls < PAGE);
  let pieces = h.pieces;
  if (i < 0) {
    i = pieces.findIndex((p) => p.id === null && p.size === PAGE);
    if (i < 0) return { ...h, refused: [...h.refused, id] };
    const at = pieces[i].at;
    pieces = [...pieces.slice(0, i), ...Array.from({ length: PAGE / cls }, (_, k) => empty(at + k * cls, cls)), ...pieces.slice(i + 1)];
  }
  return { ...h, pieces: pieces.map((p, k) => (k === i ? { ...p, id, want } : p)) };
}

function release(v: Version, h: Heap, id: number): Heap {
  const at = h.pieces.find((p) => p.id === id);
  if (!at) return h; // this allocator refused it earlier
  const pieces = h.pieces.map((p) => (p === at ? empty(p.at, p.size) : p));
  if (v === "cut") return { ...h, pieces };
  if (v === "join") return { ...h, pieces: join(pieces) };
  const page = pageOf(at), same = pieces.filter((p) => pageOf(p) === page);
  if (same.some((p) => p.id !== null)) return { ...h, pieces };
  return { ...h, pieces: [...pieces.filter((p) => pageOf(p) < page), empty(page * PAGE, PAGE), ...pieces.filter((p) => pageOf(p) > page)] };
}

/** The heap of one allocator after all these requests. */
export function replay(v: Version, ops: Op[]): Heap {
  const start: Heap = { pieces: v === "classes" ? [0, 1, 2, 3].map((k) => empty(k * PAGE, PAGE)) : [empty(0, HEAP)], refused: [] };
  return ops.reduce((h, op) => ("alloc" in op ? allocate(v, h, op.alloc, op.id) : release(v, h, op.free)), start);
}

export interface Numbers { asked: number; inside: number; free: number; largest: number; refused: number; fits: boolean }
export function numbers(v: Version, ops: Op[]): Numbers {
  const h = replay(v, ops);
  const live = h.pieces.filter((p) => p.id !== null), free = h.pieces.filter((p) => p.id === null);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const probe = replay(v, [...ops, { alloc: 12, id: -1 }]);
  return {
    asked: sum(live.map((p) => p.want)), inside: sum(live.map((p) => p.size - p.want)),
    free: sum(free.map((p) => p.size)), largest: Math.max(0, ...free.map((p) => p.size)),
    refused: h.refused.length, fits: !probe.refused.includes(-1),
  };
}

export type Guess = "fits" | "refused";
export type Start = "small" | "mixed";
export interface State {
  version: Version; ops: Op[]; next: number; note: string; guess: Guess | null;
  /** The first 12 KB refusal in each allocator, with what was free at that moment. */
  refusals: Partial<Record<Version, { free: number; largest: number }>>;
  served: Version[]; // allocators that placed a 12 KB block after some block was freed
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "version"; version: Version }
  | { type: "start"; start: Start }
  | { type: "alloc"; size: number }
  | { type: "free"; id: number }
  | { type: "freeAll" }
  | { type: "freeOther" }
  | { type: "freeSize"; size: number }
  | { type: "reset" };

export const init = (): State => ({ version: "cut", ops: [], next: 1, note: "The heap is one free piece of 64 KB.", guess: null, refusals: {}, served: [] });

export const live = (s: State): Piece[] => replay(s.version, s.ops).pieces.filter((p) => p.id !== null);
const freeing = (s: State, ids: number[], note: string): State => ({ ...s, ops: [...s.ops, ...ids.map((free) => ({ free }))], note });
/** Ids that were asked for and not given back, in every allocator, so a switch stays fair. */
export function open(ops: Op[]): { id: number; size: number }[] {
  const gone = new Set(ops.flatMap((o) => ("free" in o ? [o.free] : [])));
  return ops.flatMap((o) => ("alloc" in o && !gone.has(o.id) ? [{ id: o.id, size: o.alloc }] : []));
}

/** Note what the 12 KB requests in this list show about the allocator in use. */
function judge(s: State): State {
  let out = s;
  s.ops.forEach((op, i) => {
    if (!("alloc" in op) || op.alloc !== 12) return;
    const before = s.ops.slice(0, i);
    if (!before.some((o) => "free" in o)) return;
    const h = replay(s.version, s.ops.slice(0, i + 1));
    if (h.refused.includes(op.id)) {
      const n = numbers(s.version, before);
      if (n.free >= 12) out = { ...out, refusals: { ...out.refusals, [s.version]: { free: n.free, largest: n.largest } } };
    } else if (!out.served.includes(s.version)) out = { ...out, served: [...out.served, s.version] };
  });
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "version": return judge({ ...s, version: a.version, note: s.ops.length ? "The same requests, handled by this allocator." : s.note });
    case "start": {
      const sizes = a.start === "small" ? Array.from({ length: 21 }, () => 3) : Array.from({ length: 14 }, (_, i) => (i % 2 ? 3 : 6));
      const ops = sizes.map((alloc, i) => ({ alloc, id: i + 1 }));
      const no = replay(s.version, ops).refused.length;
      return { ...s, ops, next: ops.length + 1, note: `${ops.length} requests, ${no ? `${no} refused` : "all placed"}.` };
    }
    case "alloc": {
      const n = numbers(s.version, s.ops);
      const t = { ...s, ops: [...s.ops, { alloc: a.size, id: s.next }], next: s.next + 1 };
      const refused = replay(t.version, t.ops).refused.includes(s.next);
      const at = replay(t.version, t.ops).pieces.find((p) => p.id === s.next);
      return judge({ ...t, note: refused
        ? `Refused. ${n.free} KB is free, and the largest free piece is ${n.largest} KB.`
        : `${a.size} KB placed${at && at.size > a.size ? ` in a slot of ${at.size} KB, so ${at.size - a.size} KB of it is unused` : ""}.` });
    }
    case "free": return open(s.ops).some((o) => o.id === a.id) ? freeing(s, [a.id], "Freed one block.") : s;
    case "freeAll": return freeing(s, open(s.ops).map((o) => o.id), "Every block is freed.");
    case "freeOther": return freeing(s, live(s).filter((_, i) => i % 2 === 1).map((p) => p.id!), "Freed every second block.");
    case "freeSize": return freeing(s, open(s.ops).filter((o) => o.size === a.size).map((o) => o.id), `Freed every ${a.size} KB block.`);
    case "reset": return init();
  }
}
