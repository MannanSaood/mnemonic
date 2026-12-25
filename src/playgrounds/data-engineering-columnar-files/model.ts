// After this, the reader can answer: why does the same query read 100% of one file and under 1% of
// another, and what can I do about it? (Read fewer columns, and sort by the column you filter on, so
// that the smallest and largest value of a block rule it out before it is read.)
//
// One file holds 64 orders in 8 row groups of 8. Every value is real, and a group is skipped only if
// the filter value lies outside its min and max. Bytes per value are round numbers of our own.

export type Col = "id" | "day" | "customer" | "total" | "status" | "address";
export type Sort = "none" | "day" | "customer";
export type By = "day" | "customer";
export const COLS: { id: Col; bytes: number }[] = [
  { id: "id", bytes: 8 }, { id: "day", bytes: 2 }, { id: "customer", bytes: 4 }, { id: "total", bytes: 4 }, { id: "status", bytes: 2 }, { id: "address", bytes: 180 },
];
export const WIDTH = COLS.reduce((n, c) => n + c.bytes, 0);
export const GROUPS = 8, PER_GROUP = 8, DAYS = 16, CUSTOMERS = 8;

export interface Row { day: number; customer: number }
// 64 orders: 4 for each day and 8 for each customer, in a fixed shuffled order (37 has no factor in common with 64).
const SHUFFLED: Row[] = Array.from({ length: GROUPS * PER_GROUP }, (_, i) => (i * 37 + 11) % 64).map((n) => ({ day: Math.floor(n / 4) + 1, customer: ((n * 5) % 8) + 1 }));

export function groups(sort: Sort): Row[][] {
  const rows = [...SHUFFLED];
  if (sort !== "none") rows.sort((a, b) => a[sort] - b[sort]);
  return Array.from({ length: GROUPS }, (_, g) => rows.slice(g * PER_GROUP, (g + 1) * PER_GROUP));
}
export interface State { cols: Col[]; sort: Sort; by: By; value: number; tb: number; price: number; runs: number; guess: string | null; ran: boolean; seen: number[] }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "col"; col: Col } | { type: "all" } | { type: "sort"; value: Sort }
  | { type: "by"; value: By } | { type: "value"; value: number } | { type: "num"; field: "tb" | "price" | "runs"; value: number } | { type: "reset" };
export const init = (): State => ({ cols: ["total"], sort: "none", by: "day", value: 9, tb: 2, price: 5, runs: 1000, guess: null, ran: false, seen: [] });

export interface GroupView { min: number; max: number; read: boolean; hits: number }
export interface Result { groups: GroupView[]; read: number; hits: number; cols: Col[]; share: number; cost: number }
/** The columns that must be read: the ones asked for and the one in the filter. */
export function result(s: State): Result {
  const cols = COLS.map((c) => c.id).filter((c) => s.cols.includes(c) || c === s.by);
  const view = groups(s.sort).map((rows) => {
    const v = rows.map((r) => r[s.by]), min = Math.min(...v), max = Math.max(...v);
    return { min, max, read: s.value >= min && s.value <= max, hits: v.filter((x) => x === s.value).length };
  });
  const read = view.filter((g) => g.read).length;
  const bytes = COLS.filter((c) => cols.includes(c.id)).reduce((n, c) => n + c.bytes, 0);
  const share = (bytes / WIDTH) * (read / GROUPS);
  return { groups: view, read, hits: view.reduce((n, g) => n + g.hits, 0), cols, share, cost: share * s.tb * s.price * s.runs };
}
const remember = (s: State): State => (s.ran ? { ...s, seen: [...s.seen, result(s).share] } : s);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return s.ran ? s : remember({ ...s, ran: true });
    case "col": return remember({ ...s, cols: s.cols.includes(a.col) ? s.cols.filter((c) => c !== a.col) : [...s.cols, a.col] });
    case "all": return remember({ ...s, cols: COLS.map((c) => c.id) });
    case "sort": return remember({ ...s, sort: a.value });
    case "by": return remember({ ...s, by: a.value, value: a.value === "day" ? 9 : 4 });
    case "value": return remember({ ...s, value: Math.min(s.by === "day" ? DAYS : CUSTOMERS, Math.max(1, a.value)) });
    case "num": return { ...s, [a.field]: Number.isFinite(a.value) ? Math.max(0, a.value) : 0 };
    case "reset": return init();
  }
}
export const percent = (x: number) => (x >= 0.1 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`);
export const range = (s: State) => ({ best: Math.min(...s.seen), worst: Math.max(...s.seen) });
