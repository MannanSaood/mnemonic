// After this, the reader can answer: a table is copied while people use it, so where do I start to
// read its log? (At the position the copy shows. Later loses changes, earlier repeats them, and a
// write by key makes repeats harmless. Polling for changed rows never sees a delete.)
//
// A small simulation. The copy shows the table as it was at one position of the log, however long the
// copying takes. The reader applies the events after the chosen position to that copy.

export type Op = "insert" | "change" | "delete";
export interface Event { op: Op; id: string; euros: number; phase: "before" | "during" | "after"; silent?: boolean }
export type Mode = "log" | "poll";
export type Write = "insert" | "key";
export interface Row { id: string; euros: number }

export const START: Row[] = [{ id: "O1", euros: 40 }, { id: "O2", euros: 30 }, { id: "O3", euros: 60 }, { id: "O4", euros: 20 }];
const BEFORE: Event[] = [{ op: "insert", id: "O5", euros: 50, phase: "before" }];
const DURING: Event[] = [
  { op: "change", id: "O2", euros: 45, phase: "during" }, { op: "insert", id: "O6", euros: 35, phase: "during" }, { op: "delete", id: "O1", euros: 0, phase: "during" },
];
// Made by hand in SQL, so nobody set updated_at. The log has it all the same.
const AFTER: Event[] = [{ op: "change", id: "O3", euros: 70, phase: "after", silent: true }];
export const MAX_EXTRA = 3;

export interface State { extra: Event[]; from: number | null; mode: Mode; write: Write; again: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "from"; position: number } | { type: "mode"; value: Mode } | { type: "write"; value: Write }
  | { type: "again"; on: boolean } | { type: "do"; op: Op } | { type: "reset" };
export const init = (): State => ({ extra: [], from: null, mode: "log", write: "key", again: false, guess: null });

export const log = (s: State): Event[] => [...BEFORE, ...DURING, ...s.extra, ...AFTER];
/** The copy shows the state after this many events. */
export const COPY_AT = BEFORE.length;
export const copyEnd = (s: State) => BEFORE.length + DURING.length + s.extra.length;

export function apply(rows: Row[], events: Event[], write: Write): Row[] {
  let t = rows;
  for (const e of events) {
    if (e.op === "delete") t = t.filter((r) => r.id !== e.id);
    else if (e.op === "insert" && write === "insert") t = [...t, { id: e.id, euros: e.euros }];
    else if (t.some((r) => r.id === e.id)) t = t.map((r) => (r.id === e.id ? { ...r, euros: e.euros } : r));
    else if (write === "key") t = [...t, { id: e.id, euros: e.euros }];
  }
  return t;
}
export const source = (s: State) => apply(START, log(s), "key");
export const copy = () => apply(START, BEFORE, "key");
export function target(s: State): Row[] {
  if (s.mode === "poll") {
    const changed = new Set(log(s).slice(COPY_AT).filter((e) => e.op !== "delete" && !e.silent).map((e) => e.id));
    const now = source(s).filter((r) => changed.has(r.id));
    return apply(copy(), now.map((r) => ({ op: "insert", ...r, phase: "after" })), "key");
  }
  if (s.from === null) return copy();
  const events = log(s).slice(s.from);
  return apply(copy(), s.again ? [...events, ...events] : events, s.write);
}
export type Fault = "twice" | "gone" | "old" | "missing";
export interface View extends Row { fault: Fault | null }
/** The target next to the source: rows that are doubled, deleted there, out of date or missing. */
export function compare(s: State): View[] {
  const src = source(s), seen = new Set<string>();
  const rows: View[] = target(s).map((r) => {
    const real = src.find((x) => x.id === r.id);
    const fault: Fault | null = seen.has(r.id) ? "twice" : !real ? "gone" : real.euros !== r.euros ? "old" : null;
    seen.add(r.id);
    return { ...r, fault };
  });
  return [...rows, ...src.filter((r) => !seen.has(r.id)).map((r) => ({ ...r, fault: "missing" as const }))].sort((a, b) => a.id.localeCompare(b.id));
}
export const total = (rows: Row[]) => rows.reduce((n, r) => n + r.euros, 0);
export const right = (s: State) => compare(s).every((r) => r.fault === null);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.from !== null ? s : { ...s, guess: a.value };
    case "from": return { ...s, mode: "log", from: Math.min(log(s).length, Math.max(0, a.position)) };
    case "mode": return { ...s, mode: a.value };
    case "write": return { ...s, write: a.value };
    case "again": return { ...s, again: a.on };
    case "do": {
      if (s.extra.length >= MAX_EXTRA) return s;
      const now = apply(START, log(s).filter((e) => e.phase !== "after"), "key");
      const four = now.find((r) => r.id === "O4")!, last = now.filter((r) => r.id !== "O4" && r.id !== "O3").at(-1);
      if (a.op === "delete" && !last) return s;
      const nextId = `O${7 + s.extra.filter((e) => e.op === "insert").length}`;
      const e: Event = a.op === "insert" ? { op: "insert", id: nextId, euros: 15, phase: "during" }
        : a.op === "change" ? { op: "change", id: "O4", euros: four.euros + 10, phase: "during" }
          : { op: "delete", id: last!.id, euros: 0, phase: "during" };
      const atEnd = s.from === copyEnd(s);
      const next = { ...s, extra: [...s.extra, e] };
      return { ...next, from: atEnd ? copyEnd(next) : s.from };
    }
    case "reset": return init();
  }
}
