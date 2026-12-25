// Open invoices, answered by three indexes: which one still goes to the table?
//
// After this, the reader can answer: when does a query get by with the index alone, and why does it
// sometimes visit the table although the index has every column? (The index must hold all columns
// of the query. Then PostgreSQL still has to know that a row is visible. The visibility map says so
// for pages that nobody changed since the last vacuum. For the others it looks at the table.)
//
// The table starts with START_PAGES pages of PER_PAGE invoices, and a few of them are open. The query sums the open
// invoices per customer. The indexes:
//   plain:    (status, customer_id)
//   covering: (status, customer_id) INCLUDE (amount_cents, due_date)
//   partial:  (customer_id) INCLUDE (amount_cents, due_date) WHERE status = 'open'
// A busy hour issues ISSUED invoices and marks PAID others as paid. Paying writes a new version of
// the row. status is part of all three indexes (as a column or in the condition), so the update
// cannot be heap-only: each index that contains the new version gets a new entry. The partial one
// does not contain it. Changed pages lose their all-visible bit until VACUUM runs. Entries of old
// row versions stay in the index until then, and a scan has to look them up.
// Left out: other indexes, reuse of freed space, and dead entries that a scan marks for later
// scans. Entries per page are made up and keep the real order (a wide entry means fewer per page).

export const START_PAGES = 40, PER_PAGE = 10, ISSUED = 4, PAID = 4, MAX_HOURS = 12;
export type Name = "plain" | "covering" | "partial";
export const NAMES: Name[] = ["plain", "covering", "partial"];
export const ENTRIES_PER_PAGE: Record<Name, number> = { plain: 40, covering: 20, partial: 25 };
export type Guess = "never" | "changed" | "every";
/** An index entry for an open invoice. `live` is false once the invoice is paid. */
export interface OpenEntry { page: number; live: boolean }
export interface State {
  hours: number;
  /** Rows written so far, old versions included. It is also the next free slot. */
  slots: number;
  /** One bit per table page. */
  visible: boolean[];
  open: OpenEntry[];
  /** Entries in an index over all rows, old versions included. */
  all: number;
  /** Rows whose old version waits for VACUUM. */
  dead: number;
  written: Record<Name, number>;
  index: Name;
  /** The query also asks for a column that no index has. */
  note: boolean;
  guess: Guess | null;
  revealed: boolean;
  vacuums: number;
}

const isOpen = (id: number) => id % 17 === 5;
export const pageOf = (slot: number) => Math.floor(slot / PER_PAGE);

export const init = (): State => ({
  hours: 0, slots: START_PAGES * PER_PAGE, visible: Array(START_PAGES).fill(true),
  open: Array.from({ length: START_PAGES * PER_PAGE }, (_, id) => id).filter(isOpen).map((id) => ({ page: pageOf(id), live: true })),
  all: START_PAGES * PER_PAGE, dead: 0, written: { plain: 0, covering: 0, partial: 0 },
  index: "plain", note: false, guess: null, revealed: false, vacuums: 0,
});

export const covers = (s: State, i: Name) => i !== "plain" && !s.note;
/** Entries whose table row has to be looked at. */
export const fetches = (s: State, i: Name) => s.open.filter((e) => !covers(s, i) || !s.visible[e.page]);
export const tablePages = (s: State, i: Name) => new Set(fetches(s, i).map((e) => e.page));
export const entries = (s: State, i: Name) => (i === "partial" ? s.open.length : s.all);
export const size = (s: State, i: Name) => Math.ceil(entries(s, i) / ENTRIES_PER_PAGE[i]);
export const indexPages = (s: State, i: Name) => Math.ceil(s.open.length / ENTRIES_PER_PAGE[i]);
export const openCount = (s: State) => s.open.filter((e) => e.live).length;

function hour(s: State): State {
  const visible = [...s.visible], open = s.open.map((e) => ({ ...e }));
  let slots = s.slots;
  const write = () => {
    const page = pageOf(slots++);
    visible[page] = false;
    return page;
  };
  // pay some of the open invoices, spread over the table
  const live = open.filter((e) => e.live), stride = Math.floor(live.length / PAID);
  for (let k = 0; k < PAID; k++) {
    const e = live[k * stride + (s.hours % stride)];
    e.live = false;
    visible[e.page] = false;
    write(); // the paid version of the row
  }
  for (let k = 0; k < ISSUED; k++) open.push({ page: write(), live: true });
  const both = ISSUED + PAID;
  return {
    ...s, hours: s.hours + 1, slots, visible, open, all: s.all + both, dead: s.dead + PAID, revealed: true,
    written: { plain: s.written.plain + both, covering: s.written.covering + both, partial: s.written.partial + ISSUED },
  };
}

export type Action =
  | { type: "guess"; guess: Guess } | { type: "hour" } | { type: "vacuum" }
  | { type: "index"; index: Name } | { type: "note"; on: boolean } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "hour": return s.hours >= MAX_HOURS ? s : hour(s);
    case "vacuum": return { ...s, visible: s.visible.map(() => true), open: s.open.filter((e) => e.live), all: s.all - s.dead, dead: 0, vacuums: s.vacuums + 1 };
    case "index": return { ...s, index: a.index };
    case "note": return { ...s, note: a.on };
    case "reset": return init();
  }
}

export function summary(s: State): string | null {
  if (!s.revealed) return null;
  const n = (i: Name) => tablePages(s, i).size;
  const parts = [`For ${openCount(s)} open invoices, the plain index sends the query to ${n("plain")} table pages and the partial one to ${n("partial")}.`];
  parts.push(`The partial index has ${size(s, "partial")} ${size(s, "partial") === 1 ? "page" : "pages"}, the covering index over all rows ${size(s, "covering")}.`);
  parts.push(`Your ${s.hours} busy ${s.hours === 1 ? "hour" : "hours"} wrote ${s.written.partial} entries to the partial index and ${s.written.covering} to each of the others.`);
  if (s.note) parts.push("The note is in none of them, so all three visit the table for every invoice.");
  else if (n("partial") > 0) parts.push("The visits that are left are to pages that changed since the last VACUUM.");
  return parts.join(" ");
}
