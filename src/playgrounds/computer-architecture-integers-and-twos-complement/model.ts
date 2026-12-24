// Integers and two's complement: a retention setting in days, multiplied into milliseconds.
//
// After this, the reader can answer: why does raising a retention period from 7 to 30 days make
// a sweep delete every file, and which fix still holds at 50 days?
//
// keep_ms = days × 86,400,000 is exact on paper. The slot it is stored in has a fixed width, so
// the slot keeps the product modulo 2^32 (or 2^64), and the type says how the bits are read:
// signed (two's complement, top bit worth -2^31) or unsigned (top bit worth +2^31). The sweep then
// runs the real comparison, age_ms > keep_ms, over six files.
// Plain state + a pure step function, so it can be tested without a browser.

export type Slot = "i32" | "u32" | "i64";
export type Guard = "none" | "positive" | "checked";
export type Prediction = "month" | "nothing" | "all";
export type ChallengeId = "all" | "sneaky" | "unsigned" | "safe";

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const TWO31 = 2 ** 31;
export const TWO32 = 2 ** 32;
export const MIN_DAYS = 1;
export const MAX_DAYS = 400;
export const DAY_PRESETS = [7, 24, 25, 30, 50, 90, 365];

export const FILES: { name: string; ageMs: number; age: string }[] = [
  { name: "invoice-0412.pdf", ageMs: HOUR_MS, age: "1 hour" },
  { name: "export-july.csv", ageMs: 10 * HOUR_MS, age: "10 hours" },
  { name: "contract-v3.docx", ageMs: 3 * DAY_MS, age: "3 days" },
  { name: "logo-final.svg", ageMs: 20 * DAY_MS, age: "20 days" },
  { name: "audit-q3.zip", ageMs: 40 * DAY_MS, age: "40 days" },
  { name: "old-backup.tar", ageMs: 380 * DAY_MS, age: "380 days" },
];

export const SLOT_LABEL: Record<Slot, string> = { i32: "int32", u32: "uint32", i64: "int64" };

export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "all", text: "Raise the retention and make the sweep delete every file, even the one uploaded an hour ago." },
  { id: "sneaky", text: "Find a wrapped value that passes the keep > 0 check and still deletes files too early." },
  { id: "unsigned", text: "Make uint32 lose a file it should have kept." },
  { id: "safe", text: "Keep 50 days or more correctly." },
];

export interface FileResult { name: string; age: string; deleted: boolean; shouldDelete: boolean }
export interface Run {
  id: number;
  days: number;
  slot: Slot;
  guard: Guard;
  exact: number;
  stored: number;
  /** The guard refused the value, so the sweep did not run. */
  refused: boolean;
  files: FileResult[];
  wrong: number;
}

export interface State {
  days: number;
  slot: Slot;
  guard: Guard;
  runs: Run[];
  nextId: number;
  prediction: Prediction | null;
  done: Record<ChallengeId, boolean>;
}

export type Action =
  | { type: "days"; value: number }
  | { type: "slot"; value: Slot }
  | { type: "guard"; value: Guard }
  | { type: "sweep" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  days: 30, slot: "i32", guard: "none", runs: [], nextId: 1, prediction: null,
  done: { all: false, sneaky: false, unsigned: false, safe: false },
});

/** The product as arithmetic on paper gives it. Exact in a double for every day count here. */
export const exactMs = (days: number) => days * DAY_MS;

/** The low 32 bits of a non-negative or negative whole number, read as unsigned. */
export const low32 = (v: number) => ((v % TWO32) + TWO32) % TWO32;

/** Read 32 bits as two's complement: the same bits, with the top bit worth -2^31 instead of +2^31. */
export const asSigned = (bits: number) => (bits >= TWO31 ? bits - TWO32 : bits);

/** What the slot holds after the store, read back through the slot's own type. */
export function store(v: number, slot: Slot): number {
  if (slot === "i64") return v; // every value here is far below 2^53, let alone 2^63
  return slot === "u32" ? low32(v) : asSigned(low32(v));
}

/** Bits 31 (left) to 0 (right) of the low 32 bits. */
export const bits32 = (v: number) => low32(v).toString(2).padStart(32, "0").split("").map(Number);

export const hex32 = (v: number) => "0x" + low32(v).toString(16).toUpperCase().padStart(8, "0");

/** How many whole times the exact value went round the slot's range. */
export function laps(exact: number, slot: Slot): number {
  if (slot === "i64") return 0;
  return (exact - store(exact, slot)) / TWO32;
}

/** Where the stored value sits in the slot's range, 0 to 1. */
export function position(stored: number, slot: Slot): number {
  if (slot === "i32") return (stored + TWO31) / TWO32;
  if (slot === "u32") return stored / TWO32;
  return 0.5 + stored / 2 ** 64;
}

export const fmt = (n: number) => (n < 0 ? "−" : "") + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Milliseconds as days or hours, for people. */
export function human(ms: number): string {
  const a = Math.abs(ms);
  const sign = ms < 0 ? "−" : "";
  if (a >= DAY_MS) return `${sign}${trim(a / DAY_MS)} days`;
  return `${sign}${trim(a / HOUR_MS)} hours`;
}
const trim = (x: number) => x.toFixed(1).replace(/\.0$/, "");

export function sweep(days: number, slot: Slot, guard: Guard, id = 0): Run {
  const exact = exactMs(days);
  const stored = store(exact, slot);
  const refused = guard === "checked" ? stored !== exact : guard === "positive" ? stored <= 0 : false;
  const files = FILES.map((f) => ({
    name: f.name, age: f.age,
    deleted: !refused && f.ageMs > stored,
    shouldDelete: f.ageMs > exact,
  }));
  return { id, days, slot, guard, exact, stored, refused, files, wrong: files.filter((f) => f.deleted && !f.shouldDelete).length };
}

export function runText(r: Run): string {
  const head = `${r.days} days in ${SLOT_LABEL[r.slot]}`;
  if (r.refused) return `${head}: the ${r.guard === "checked" ? "checked multiply" : "keep > 0 check"} refused ${r.guard === "checked" ? "the overflow" : fmt(r.stored)}. Nothing was deleted, and an error was raised.`;
  const n = r.files.filter((f) => f.deleted).length;
  if (r.wrong === 0) return `${head}: keep = ${fmt(r.stored)} ms (${human(r.stored)}). Deleted ${n}, all past their date.`;
  return `${head}: keep = ${fmt(r.stored)} ms (${human(r.stored)}). Deleted ${n} of ${r.files.length}, ${r.wrong} of them too early.`;
}

export const predictionRevealed = (s: State) => s.runs.some((r) => r.days === 30 && r.slot === "i32" && r.guard === "none");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "days": return { ...s, days: Math.max(MIN_DAYS, Math.min(MAX_DAYS, Math.round(a.value) || MIN_DAYS)) };
    case "slot": return { ...s, slot: a.value };
    case "guard": return { ...s, guard: a.value };
    case "predict": return predictionRevealed(s) ? s : { ...s, prediction: a.value };
    case "sweep": {
      const r = sweep(s.days, s.slot, s.guard, s.nextId);
      return {
        ...s, runs: [r, ...s.runs].slice(0, 8), nextId: s.nextId + 1,
        done: {
          all: s.done.all || (r.files.every((f) => f.deleted) && r.wrong > 0),
          sneaky: s.done.sneaky || (r.guard === "positive" && !r.refused && r.wrong > 0),
          unsigned: s.done.unsigned || (r.slot === "u32" && r.wrong > 0),
          safe: s.done.safe || (r.days >= 50 && !r.refused && r.stored === r.exact),
        },
      };
    }
    case "reset": return init();
  }
}
