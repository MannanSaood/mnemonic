// After this, the reader can answer: which way of writing makes a second run harmless, and what else
// must stay the same between two runs? (Replace the slice for one day, in one step. And tell the job
// which day it is for, because a clock gives another answer tomorrow.)
//
// A job loads Tuesday's six orders into a table that already holds Monday. It stops half way and is
// run again. Every total is added up from the rows that are in the table at that moment.

export type Design = "append" | "merge" | "replace";
export interface Row { id: string; day: "Mon" | "Tue" | "Wed"; euros: number }
const rows = (day: Row["day"], list: [string, number][]): Row[] => list.map(([id, euros]) => ({ id, day, euros }));
export const MON = rows("Mon", [["M1", 30], ["M2", 70]]);
export const TUE = rows("Tue", [["T1", 40], ["T2", 25], ["T3", 60], ["T4", 35], ["T5", 50], ["T6", 20]]);
export const WED = rows("Wed", [["W1", 45], ["W2", 55]]);

export interface State {
  stop: number; // the first run stops after this many rows
  runs: number;
  cancelled: boolean; // T4 is cancelled at the source after the first run
  clock: boolean; // the job works out "yesterday" from the clock, and the second run is a day later
  guess: string | null;
}
export type Action =
  | { type: "guess"; value: string } | { type: "stop"; after: number } | { type: "run" }
  | { type: "cancelled"; on: boolean } | { type: "clock"; on: boolean } | { type: "again" } | { type: "reset" };
export const init = (): State => ({ stop: 3, runs: 0, cancelled: false, clock: false, guess: null });

/** What the source says about Tuesday now. */
export const source = (s: State) => TUE.filter((r) => !(s.cancelled && s.runs > 1 && r.id === "T4"));

function load(table: Row[], day: Row["day"], input: Row[], design: Design, stop: number): Row[] {
  const part = input.slice(0, stop), whole = part.length === input.length;
  if (design === "append") return [...table, ...part];
  if (design === "merge") return [...table.filter((r) => !part.some((p) => p.id === r.id)), ...part];
  // Replace: delete the day and insert it again in one transaction. If the job stops, nothing has changed.
  return whole ? [...table.filter((r) => r.day !== day), ...input] : table;
}
export function table(s: State, design: Design): Row[] {
  let t = MON;
  for (let run = 1; run <= s.runs; run++) {
    const first = run === 1, other = s.clock && !first;
    t = load(t, other ? "Wed" : "Tue", other ? WED : first ? TUE : source(s), design, first ? s.stop : 99);
  }
  return t;
}
export const tuesday = (t: Row[]) => t.filter((r) => r.day === "Tue");
export const total = (t: Row[]) => t.reduce((n, r) => n + r.euros, 0);
export const right = (s: State, d: Design) => total(tuesday(table(s, d))) === total(source(s));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.runs > 1 ? s : { ...s, guess: a.value };
    case "stop": return { ...s, stop: Math.min(5, Math.max(0, a.after)) };
    case "run": return s.runs >= 4 ? s : { ...s, runs: s.runs + 1 };
    case "cancelled": return { ...s, cancelled: a.on };
    case "clock": return { ...s, clock: a.on };
    case "again": return { ...s, runs: 0 };
    case "reset": return init();
  }
}
