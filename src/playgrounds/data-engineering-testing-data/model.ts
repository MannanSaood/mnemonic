// After this, the reader can answer: the code is unchanged and tested, so how can the report be wrong,
// and which few checks find that? (Today's rows are new. Four cheap checks and a row count find most
// faults, as long as people still read what the checks say.)
//
// The checks below are run on the rows of each bad day. False alarms and the number of warnings that
// a team reads are assumptions, and the reader sets the second one.

export interface Order { id: number; customer: string; status: string; euros: number }
const CUSTOMERS = ["Ana", "Ben", "Cleo", "Dev"], STATUS = ["paid", "open", "sent"], USUAL = 8;
export const GOOD: Order[] = [
  { id: 101, customer: "Ana", status: "paid", euros: 40 }, { id: 102, customer: "Ben", status: "sent", euros: 25 },
  { id: 103, customer: "Cleo", status: "paid", euros: 60 }, { id: 104, customer: "Dev", status: "open", euros: 15 },
  { id: 105, customer: "Ana", status: "sent", euros: 30 }, { id: 106, customer: "Cleo", status: "paid", euros: 20 },
  { id: 107, customer: "Ben", status: "paid", euros: 45 }, { id: 108, customer: "Dev", status: "sent", euros: 15 },
];
export type Fault = "double" | "empty" | "word" | "link" | "half";
export const DAYS: { id: Fault; day: number; name: string; change: (o: Order[]) => Order[] }[] = [
  { id: "double", day: 6, name: "The app sent two orders twice", change: (o) => [...o, o[2], o[6]] },
  { id: "empty", day: 11, name: "A form lost the customer", change: (o) => o.map((x) => (x.id === 104 ? { ...x, customer: "" } : x)) },
  { id: "word", day: 17, name: "A new status came up", change: (o) => o.map((x) => (x.id === 107 ? { ...x, status: "disputed" } : x)) },
  { id: "link", day: 22, name: "An order for an unknown customer", change: (o) => o.map((x) => (x.id === 105 ? { ...x, customer: "Zoe" } : x)) },
  { id: "half", day: 28, name: "The file broke off half way", change: (o) => o.slice(0, 4) },
];
export type CheckId = "unique" | "given" | "known" | "exists" | "count" | "same";
/** `failing` returns the places of bad rows, or [-1] when the table as a whole is odd. */
export const CHECKS: { id: CheckId; name: string; cheap: boolean; falseAlarms: number; failing: (o: Order[]) => number[] }[] = [
  { id: "unique", name: "Order id is unique", cheap: true, falseAlarms: 0, failing: (o) => o.flatMap((x, i) => (o.findIndex((y) => y.id === x.id) < i ? [i] : [])) },
  { id: "given", name: "Customer is not empty", cheap: true, falseAlarms: 0, failing: (o) => o.flatMap((x, i) => (x.customer ? [] : [i])) },
  { id: "known", name: "Status is a known word", cheap: true, falseAlarms: 0, failing: (o) => o.flatMap((x, i) => (STATUS.includes(x.status) ? [] : [i])) },
  { id: "exists", name: "Customer exists", cheap: true, falseAlarms: 1, failing: (o) => o.flatMap((x, i) => (!x.customer || CUSTOMERS.includes(x.customer) ? [] : [i])) },
  { id: "count", name: "At least 70% of the usual rows", cheap: false, falseAlarms: 1, failing: (o) => (o.length < USUAL * 0.7 ? [-1] : []) },
  { id: "same", name: "Revenue within 5% of yesterday", cheap: false, falseAlarms: 21, failing: (o) => { const sum = (r: Order[]) => r.reduce((n, x) => n + x.euros, 0); return Math.abs(sum(o) / sum(GOOD) - 1) > 0.05 ? [-1] : []; } },
];
export type Mode = "off" | "warn" | "stop";
export interface State { modes: Record<CheckId, Mode>; reads: number; day: Fault; ran: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "mode"; check: CheckId; value: Mode } | { type: "reads"; value: number } | { type: "day"; value: Fault } | { type: "reset" };
const off: Record<CheckId, Mode> = { unique: "off", given: "off", known: "off", exists: "off", count: "off", same: "off" };
export const init = (): State => ({ modes: off, reads: 5, day: "double", ran: false, guess: null });

export const rows = (f: Fault) => DAYS.find((d) => d.id === f)!.change(GOOD);
export type Outcome = "stopped" | "warned" | "ignored" | "unseen";
export interface Result { warnings: number; ignored: boolean; late: number; days: Record<Fault, Outcome>; through: number }
export function result(s: State): Result {
  const on = (m: Mode) => CHECKS.filter((c) => s.modes[c.id] === m);
  const hits = (c: (typeof CHECKS)[number], f: Fault) => c.failing(rows(f)).length > 0;
  const real = on("warn").reduce((n, c) => n + DAYS.filter((d) => hits(c, d.id)).length, 0);
  const warnings = real + on("warn").reduce((n, c) => n + c.falseAlarms, 0), ignored = warnings > s.reads;
  const days = Object.fromEntries(DAYS.map((d) => [d.id, on("stop").some((c) => hits(c, d.id)) ? "stopped" : on("warn").some((c) => hits(c, d.id)) ? (ignored ? "ignored" : "warned") : "unseen"])) as Record<Fault, Outcome>;
  const through = Object.values(days).filter((o) => o === "ignored" || o === "unseen").length;
  return { warnings, ignored, late: on("stop").reduce((n, c) => n + c.falseAlarms, 0), days, through };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true, modes: { ...off, unique: "stop", given: "stop", known: "stop", exists: "stop" } };
    case "mode": return { ...s, modes: { ...s.modes, [a.check]: a.value } };
    case "reads": return { ...s, reads: Math.min(40, Math.max(0, Math.round(a.value))) };
    case "day": return { ...s, day: a.value };
    case "reset": return init();
  }
}
