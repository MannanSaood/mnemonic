// Slotted page: one 8 KB page of a jobs table, and an index that points into it in two ways.
//
// After this, the reader can answer: why does a page with enough free bytes refuse a row, and why
// do index entries survive when the page is compacted? (Deletes and updates leave holes between
// rows, and a new row needs one gap. Compaction slides rows together, and only the slot array
// learns the new offsets. A pointer that says "page 7, slot 3" never has to change.)
//
// Sizes follow PostgreSQL: 8,192-byte page, 24-byte header, 4 bytes per slot, rows placed from the
// end of the page backwards. Two simplifications, both said in the lesson: an update writes the new
// version into the gap and repoints the same slot (PostgreSQL gives the new version its own slot),
// and a deleted row's index entry goes at once, so its slot is free straight away.

export const PAGE = 8192;
export const HEADER = 24;
export const SLOT = 4;
export const NEW_ROW = 1500;
export const GROW = 200;
export const PAGE_NO = 7;

export interface Rec { off: number; len: number; job: number }
export type Slot = Rec | null;
/** What the index holds for one job: the slot, and the byte offset recorded when it was indexed. */
export interface Entry { job: number; slot: number; off: number }
export type Guess = "both" | "slot" | "none";

export interface State {
  slots: Slot[];
  /** Start of the row area. It only moves up when the page is compacted. */
  upper: number;
  index: Entry[];
  nextJob: number;
  selected: number | null;
  guess: Guess | null;
  compactions: number;
  bytesJoined: number;
  refused: number;
  /** After the first compaction that moved rows: how many entries each pointer style still finds. */
  first: { total: number; slotOk: number; offsetOk: number; moved: number } | null;
  msg: { ok: boolean; text: string };
}

const SIZES = [900, 1200, 600, 1100, 1200, 1300, 1000];

export function init(): State {
  let upper = PAGE;
  const slots = SIZES.map((len, i) => { upper -= len; return { off: upper, len, job: 101 + i }; });
  return {
    slots, upper, index: slots.map((r, i) => ({ job: r.job, slot: i, off: r.off })), nextJob: 101 + SIZES.length,
    selected: 102, guess: null, compactions: 0, bytesJoined: 0, refused: 0, first: null,
    msg: { ok: true, text: "Seven jobs fill most of the page. Click a row to select it, then delete it or update it." },
  };
}

const live = (slots: Slot[]) => slots.filter((s): s is Rec => s !== null).sort((a, b) => a.off - b.off);
export const lower = (slots: Slot[]) => HEADER + SLOT * slots.length;
export interface Hole { off: number; len: number }
export interface Layout { lower: number; upper: number; gap: number; holes: Hole[]; holeBytes: number; free: number }

export function layout({ slots, upper }: Pick<State, "slots" | "upper">): Layout {
  const lo = lower(slots);
  const holes: Hole[] = [];
  let at = upper;
  for (const r of live(slots)) {
    if (r.off > at) holes.push({ off: at, len: r.off - at });
    at = r.off + r.len;
  }
  if (at < PAGE) holes.push({ off: at, len: PAGE - at });
  const holeBytes = holes.reduce((a, h) => a + h.len, 0);
  const gap = upper - lo;
  return { lower: lo, upper, gap, holes, holeBytes, free: gap + holeBytes };
}

export type Read = "ok" | "stale" | "wrong";
/** What a reader finds by following a slot pointer: always the row, because the slot is kept current. */
export function readBySlot(s: State, e: Entry): Read {
  return s.slots[e.slot]?.job === e.job ? "ok" : "wrong";
}
/** What a reader finds at the byte offset the index remembers. */
export function readByOffset(s: State, e: Entry): { read: Read; note: string } {
  const at = live(s.slots).find((r) => e.off >= r.off && e.off < r.off + r.len);
  if (!at) return { read: "stale", note: "old bytes" };
  if (at.job === e.job && at.off === e.off) return { read: "ok", note: "found" };
  return { read: "wrong", note: at.off === e.off ? `job ${at.job}` : `middle of job ${at.job}` };
}
export const found = (s: State) => ({
  total: s.index.length,
  slotOk: s.index.filter((e) => readBySlot(s, e) === "ok").length,
  offsetOk: s.index.filter((e) => readByOffset(s, e).read === "ok").length,
});

export type Action =
  | { type: "select"; job: number }
  | { type: "guess"; guess: Guess }
  | { type: "insert" }
  | { type: "update" }
  | { type: "delete" }
  | { type: "compact" }
  | { type: "reset" };

const n = (x: number) => x.toLocaleString("en-US");

export function step(s: State, a: Action): State {
  const l = layout(s);
  const i = s.slots.findIndex((r) => r !== null && r.job === s.selected);
  const refuse = (what: string, need: number): State => ({
    ...s, refused: s.refused + 1,
    msg: {
      ok: false,
      text: l.free >= need
        ? `Refused. ${what} needs ${n(need)} bytes in one piece. The page has ${n(l.free)} free, but the gap is only ${n(l.gap)}; the rest is in holes. Compact the page.`
        : `Refused. ${what} needs ${n(need)} bytes and the page has only ${n(l.free)} free in total. The database would use another page.`,
    },
  });
  switch (a.type) {
    case "select": return { ...s, selected: a.job };
    case "guess": return s.first ? s : { ...s, guess: a.guess };
    case "insert": {
      const free = s.slots.indexOf(null);
      const need = NEW_ROW + (free < 0 ? SLOT : 0);
      if (l.gap < need) return refuse("The new row", need);
      const slot = free < 0 ? s.slots.length : free;
      const rec: Rec = { off: s.upper - NEW_ROW, len: NEW_ROW, job: s.nextJob };
      const slots = [...s.slots];
      slots[slot] = rec;
      return {
        ...s, slots, upper: rec.off, nextJob: s.nextJob + 1, selected: rec.job,
        index: [...s.index, { job: rec.job, slot, off: rec.off }],
        msg: { ok: true, text: `Job ${rec.job} went to the low end of the row area. The index stores page ${PAGE_NO}, slot ${slot + 1}${free < 0 ? "" : ", a slot that a deleted row had freed"}.` },
      };
    }
    case "update": {
      if (i < 0) return s;
      const old = s.slots[i]!;
      const len = old.len + GROW;
      if (l.gap < len) return refuse(`The longer version of job ${old.job}`, len);
      const slots = [...s.slots];
      slots[i] = { off: s.upper - len, len, job: old.job };
      return {
        ...s, slots, upper: s.upper - len,
        msg: { ok: true, text: `Job ${old.job} grew by ${GROW} bytes and no longer fits where it was. The new version went into the gap, slot ${i + 1} now points there, and the old ${n(old.len)} bytes are a hole.` },
      };
    }
    case "delete": {
      if (i < 0) return s;
      const old = s.slots[i]!;
      const slots = [...s.slots];
      slots[i] = null;
      return {
        ...s, slots, index: s.index.filter((e) => e.job !== old.job), selected: null,
        msg: { ok: true, text: `Job ${old.job} is gone and slot ${i + 1} is empty. No other row moved, so its ${n(old.len)} bytes are now a hole.` },
      };
    }
    case "compact": {
      if (l.holeBytes === 0) return { ...s, msg: { ok: true, text: "There are no holes. All the free space is already in the gap." } };
      let upper = PAGE, moved = 0;
      const slots = [...s.slots];
      for (const r of live(s.slots).reverse()) {
        upper -= r.len;
        if (upper !== r.off) moved++;
        slots[s.slots.indexOf(r)] = { ...r, off: upper };
      }
      const next: State = { ...s, slots, upper, compactions: s.compactions + 1, bytesJoined: s.bytesJoined + l.holeBytes };
      const f = found(next);
      return {
        ...next, first: s.first ?? (moved > 0 ? { ...f, moved } : null),
        msg: { ok: true, text: `${moved} row${moved === 1 ? "" : "s"} slid towards the end of the page and ${n(l.holeBytes)} bytes of holes joined the gap. ${moved} slot${moved === 1 ? "" : "s"} changed. No index entry did.` },
      };
    }
    case "reset": return init();
  }
}

/** The closing sentence, once a compaction has moved rows. */
export function summary(s: State): string | null {
  if (!s.first) return null;
  const f = found(s);
  const broken = f.total - f.offsetOk;
  return `You compacted ${s.compactions === 1 ? "once" : `${s.compactions} times`} and got ${n(s.bytesJoined)} bytes back into the gap. By slot, ${f.slotOk} of ${f.total} index entries still find their row. By byte offset, ${f.offsetOk} of ${f.total} do, so ${broken} would need rewriting in every index on the table.`;
}
