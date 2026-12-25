// After this, the reader can answer: a customer moved, so why did last year's report change, and
// should every change be kept as history? (Overwriting moves old sales as well. Keep a row per
// period for facts that change, and overwrite only what was never true.)
//
// Three customers buy the same amount each quarter for two years. Ana changes region in one quarter
// that the reader picks. Every number in the reports is added up from the 24 sales.

export type Region = "North" | "South";
export type Design = "overwrite" | "versions";
export type Kind = "move" | "typo";
export type Question = "then" | "now";
export type Customer = "Ana" | "Ben" | "Cai";

export const QUARTERS = ["Q1 25", "Q2 25", "Q3 25", "Q4 25", "Q1 26", "Q2 26", "Q3 26", "Q4 26"];
export const SPEND: Record<Customer, number> = { Ana: 100, Ben: 50, Cai: 80 };
const HOME: Record<Exclude<Customer, "Ana">, Region> = { Ben: "North", Cai: "South" };
export const CUSTOMERS: Customer[] = ["Ana", "Ben", "Cai"];

export interface State { at: number; kind: Kind; question: Question; happened: boolean; logins: boolean; guess: string | null; revealed: boolean }
export type Action =
  | { type: "guess"; value: string } | { type: "at"; quarter: number } | { type: "kind"; value: Kind } | { type: "question"; value: Question }
  | { type: "change" } | { type: "logins"; on: boolean } | { type: "reset" };
export const init = (): State => ({ at: 6, kind: "move", question: "then", happened: false, logins: false, guess: null, revealed: false });

/** The region the stored customer table gives Ana for a sale in this quarter. */
export function stored(s: State, d: Design, quarter: number): Region {
  if (!s.happened) return "North";
  if (d === "overwrite" || s.question === "now") return "South";
  return quarter < s.at ? "North" : "South";
}
/** What is true in the world. A typo was never true, so Ana was in the South all the time. */
export function truth(s: State, quarter: number): Region {
  if (!s.happened) return "North";
  if (s.kind === "typo" || s.question === "now") return "South";
  return quarter < s.at ? "North" : "South";
}
export type Report = Record<Region, number>;
export function report(year: 0 | 1, ana: (quarter: number) => Region): Report {
  const out: Report = { North: 0, South: 0 };
  for (let q = year * 4; q < year * 4 + 4; q++) for (const c of CUSTOMERS) out[c === "Ana" ? ana(q) : HOME[c]] += SPEND[c];
  return out;
}
export const reports = (s: State, d: Design) => ([0, 1] as const).map((y) => {
  const got = report(y, (q) => stored(s, d, q)), want = report(y, (q) => truth(s, q));
  return { year: 2025 + y, got, want, right: got.North === want.North };
});
export const right = (s: State, d: Design) => reports(s, d).every((r) => r.right);
/** Rows in the customer table. Keeping history of a daily login adds a row per customer and day. */
export const rows = (s: State, d: Design) => d === "overwrite" ? 3 : s.logins ? 3 * 730 : s.happened ? 4 : 3;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "at": return { ...s, at: Math.min(7, Math.max(1, a.quarter)) };
    case "kind": return { ...s, kind: a.value };
    case "question": return { ...s, question: a.value };
    case "change": return { ...s, happened: true, revealed: true };
    case "logins": return { ...s, logins: a.on };
    case "reset": return init();
  }
}
