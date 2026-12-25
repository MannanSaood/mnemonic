// Purpose: after this, the reader can answer: "All my rows rendered again. Did the page change, and
// is that a problem?"
//
// One insight: "the function ran" and "the page changed" are two different counts. A render can
// call every component and change nothing.
//
// The View runs a real React list and measures it: a layout effect in each component counts the
// calls, a MutationObserver counts the changes on the page. This file holds the orders, the
// expected difference, and what the measurements mean.

export interface Order { id: string; customer: string; city: string }
const CUSTOMERS = ["Amara Osei", "Ben Fischer", "Chloe Martin", "Dev Patel", "Elif Kaya", "Farah Haddad", "Goran Babic", "Hana Sato"];
const CITIES = ["Accra", "Bremen", "Lyon", "Pune", "Izmir", "Tunis", "Split", "Osaka"];
export const SIZES = [8, 400] as const;
export type Size = (typeof SIZES)[number];

/** Order numbers go up by 7, so that a second digit already removes some of them. */
export const makeOrders = (n: number): Order[] =>
  Array.from({ length: n }, (_, i) => ({ id: `ORD-${4100 + i * 7}`, customer: CUSTOMERS[i % 8], city: CITIES[(i * 3) % 8] }));
export const textOf = (o: Order) => `${o.id} ${o.customer}, ${o.city}`;
export const matching = (orders: Order[], query: string): Order[] =>
  orders.filter((o) => textOf(o).toLowerCase().includes(query.trim().toLowerCase()));

/** Rows that a commit has to add or remove to get from one result to the next. */
export function difference(before: Order[], after: Order[]): { added: string[]; removed: string[] } {
  const a = new Set(before.map((o) => o.id)), b = new Set(after.map((o) => o.id));
  return { added: [...b].filter((id) => !a.has(id)), removed: [...a].filter((id) => !b.has(id)) };
}

export type Mode = "react" | "rewrite";
/** One measured update of the real list. */
export interface Run {
  what: string;
  mode: Mode;
  size: Size;
  /** Component functions that ran, and how many of them were rows. */
  ran: number;
  rowsRan: number;
  /** Rows added or removed and texts changed on the page. */
  touched: number;
  ms: number;
  ticksBefore: number;
  ticksAfter: number;
  /** Ticks in rows that no longer match the search are expected to go. */
  ticksExpected: number;
}

export type Predict = "none" | "eight" | "first";
export const PREDICT_ANSWER: Predict = "none";
export type Goal = "idle" | "part" | "lost";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "idle", text: "Run every row without changing the page." },
  { id: "part", text: "Change the page and keep at least one tick." },
  { id: "lost", text: "Lose the ticks of rows that still match." },
];

export interface State { size: Size; mode: Mode; runs: Run[]; predict: Predict | null; done: Goal[]; ran: number; touched: number }
export type Action =
  | { type: "size"; value: Size }
  | { type: "mode"; value: Mode }
  | { type: "measured"; run: Run }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ size: 8, mode: "react", runs: [], predict: null, done: [], ran: 0, touched: 0 });
export const idle = (r: Run) => r.rowsRan > 0 && r.touched === 0;
export const lost = (r: Run) => r.ticksExpected - r.ticksAfter;
export const revealed = (s: State) => s.runs.some(idle);

export function verdict(r: Run): string {
  if (lost(r) > 0) return `All rows were replaced by new ones that look the same. ${lost(r)} ${lost(r) === 1 ? "tick" : "ticks"} went with the old rows.`;
  if (r.touched === 0) return `${r.ran} functions ran and the results on the page did not change.`;
  if (r.mode === "rewrite") return `${r.ran} functions ran, and every row on the page was replaced.`;
  return `${r.ran} functions ran. React changed ${r.touched} ${r.touched === 1 ? "thing" : "things"} on the page and left the other rows alone.`;
}

function reached(r: Run): Goal[] {
  const out: Goal[] = [];
  if (idle(r)) out.push("idle");
  if (r.touched > 0 && r.ticksAfter > 0 && r.mode === "react") out.push("part");
  if (lost(r) > 0) out.push("lost");
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "size": return { ...s, size: a.value };
    case "mode": return { ...s, mode: a.value };
    case "measured": return {
      ...s, runs: [...s.runs, a.run].slice(-6), ran: s.ran + a.run.ran, touched: s.touched + a.run.touched,
      done: [...new Set([...s.done, ...reached(a.run)])],
    };
  }
}
