// After this, the reader can answer: another team changes its data, so which check finds which change,
// and how much is wrong by then? (Names and types find changes of shape. Only a check that knows the
// meaning finds cents instead of euros, and the build is the cheapest place for it.)
//
// A small simulation. Each check is a real test on a few rows, as the producer sends them after the
// change. The delays are assumptions.

export interface Row { amount?: number; total?: number; status?: string; country?: string }
export type Change = "rename" | "cents" | "status" | "drop";
export const CHANGES: { id: Change; name: string; does: string; row: Row; sample: Row }[] = [
  { id: "rename", name: "New name", does: "amount is now called total", row: { total: 25, status: "paid", country: "FR" }, sample: { total: 25, status: "paid", country: "FR" } },
  { id: "cents", name: "New unit", does: "amount is now in cents", row: { amount: 2500, status: "paid", country: "FR" }, sample: { amount: 2500, status: "paid", country: "FR" } },
  // The producer's test data has only paid orders. The new status turns up with real customers.
  { id: "status", name: "New value", does: "status can now be disputed", row: { amount: 25, status: "disputed", country: "FR" }, sample: { amount: 25, status: "paid", country: "FR" } },
  { id: "drop", name: "Dropped field", does: "country is no longer sent", row: { amount: 25, status: "paid" }, sample: { amount: 25, status: "paid" } },
];
export type Check = "schema" | "example" | "entrance" | "nightly";
export type Place = "build" | "entrance" | "nightly" | "report";
const FIELDS = { amount: "number", status: "string", country: "string" } as const;
const shape = (r: Row) => Object.entries(FIELDS).every(([f, t]) => typeof r[f as keyof Row] === t);
/** Normal payments in this shop are between €1 and €500. */
const values = (r: Row) => shape(r) && r.amount! >= 1 && r.amount! <= 500 && (r.status === "paid" || r.status === "open");
export const CHECKS: { id: Check; place: Place; name: string; passes: (c: { row: Row; sample: Row }) => boolean }[] = [
  { id: "schema", place: "build", name: "names and types", passes: (c) => shape(c.sample) },
  { id: "example", place: "build", name: "an order of €25 arrives as 25", passes: (c) => c.sample.amount === 25 },
  { id: "entrance", place: "entrance", name: "values of each row", passes: (c) => values(c.row) },
  { id: "nightly", place: "nightly", name: "values, each night", passes: (c) => values(c.row) },
];
/** Days until a wrong number is seen when nothing checks. */
export const UNSEEN = 9;

export interface State { on: Check[]; perDay: number; ran: boolean; guess: string | null }
export type Action = { type: "guess"; value: string } | { type: "run" } | { type: "toggle"; check: Check } | { type: "perDay"; value: number } | { type: "reset" };
export const init = (): State => ({ on: ["schema"], perDay: 10000, ran: false, guess: null });

export interface Found { place: Place; by: Check | null; wrong: number; held: number }
export function found(s: State, id: Change): Found {
  const change = CHANGES.find((c) => c.id === id)!;
  const by = CHECKS.find((k) => s.on.includes(k.id) && !k.passes(change));
  if (!by) return { place: "report", by: null, wrong: UNSEEN * s.perDay, held: 0 };
  // At the entrance no wrong row gets in. Half a day of rows waits until the teams have talked.
  return { place: by.place, by: by.id, wrong: by.place === "nightly" ? s.perDay : 0, held: by.place === "entrance" ? s.perDay / 2 : 0 };
}
export const total = (s: State) => CHANGES.map((c) => found(s, c.id)).reduce((n, f) => ({ wrong: n.wrong + f.wrong, held: n.held + f.held }), { wrong: 0, held: 0 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true };
    case "toggle": return { ...s, on: s.on.includes(a.check) ? s.on.filter((c) => c !== a.check) : [...s.on, a.check] };
    case "perDay": return { ...s, perDay: Math.min(100000, Math.max(1000, Math.round(a.value / 1000) * 1000)) };
    case "reset": return init();
  }
}
