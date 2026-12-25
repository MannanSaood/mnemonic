// After this, the reader can answer: can I run this report on the live database, or do I need a
// replica or a warehouse? (It depends on how much the report reads, and how old the answer may be.)
//
// A small simulation with one shared resource, the disk. Assumptions: 10,000 page reads a second per
// machine, 8 rows on a page, 10 pages for a checkout. A page takes 4 ms when the disk is idle and
// 4 / (1 - load) when it is not, which is the usual queueing curve. A report takes what is left, up to
// 95% load. The warehouse reads 3 columns of 50 and was loaded at 02:00; it is now 15:00. The replica
// is set to let a long report finish, so replay may wait for as long as the report runs.

export type Place = "live" | "replica" | "warehouse";
export type Question = "year" | "tonight";

export const DISK = 10_000, ROWS_PER_PAGE = 8, CHECKOUT_PAGES = 10, PAGE_MS = 4, FULL = 0.95;
export const SIZES = [1, 2, 5, 10, 20, 50, 100, 200]; // million orders
export const RATE = { quiet: 100, sale: 600 };
export const QUESTIONS: Record<Question, { label: string; share: number; maxAge: number; ageText: string }> = {
  year: { label: "Revenue per product, whole year", share: 1, maxAge: 24 * 3600, ageText: "a day" },
  tonight: { label: "Which items run out tonight?", share: 0.004, maxAge: 300, ageText: "5 minutes" },
};
export const PLACES: Place[] = ["live", "replica", "warehouse"];
export const SLOW_LIMIT = 10; // seconds of slow checkouts we accept
export const WAIT_LIMIT = 300; // seconds a person waits for the report

export interface State { size: number; sale: boolean; question: Question; ran: Place[]; guess: string | null; revealed: boolean; runs: number }
export type Action =
  | { type: "guess"; value: string } | { type: "size"; value: number } | { type: "sale"; on: boolean }
  | { type: "question"; value: Question } | { type: "run"; place: Place } | { type: "reset" };
export const init = (): State => ({ size: 4, sale: true, question: "year", ran: [], guess: null, revealed: false, runs: 0 });

const checkoutMs = (load: number) => Math.round((CHECKOUT_PAGES * PAGE_MS) / (1 - load));
export interface Result { seconds: number; checkout: number; normal: number; slowed: number; age: number; shopOk: boolean; timeOk: boolean; ageOk: boolean; ok: boolean }

export function result(s: State, place: Place): Result {
  const q = QUESTIONS[s.question], rate = s.sale ? RATE.sale : RATE.quiet;
  const live = (rate * CHECKOUT_PAGES) / DISK;
  const pages = ((SIZES[s.size] * 1e6) / ROWS_PER_PAGE) * q.share;
  const speed = place === "live" ? (FULL - live) * DISK : place === "replica" ? (FULL - 0.1) * DISK : FULL * DISK;
  const seconds = (place === "warehouse" ? pages * (3 / 50) : pages) / speed;
  const normal = checkoutMs(live), checkout = place === "live" ? checkoutMs(FULL) : normal;
  const age = place === "live" ? 0 : place === "replica" ? Math.max(1, seconds) : 13 * 3600;
  const shopOk = place !== "live" || seconds <= SLOW_LIMIT, timeOk = seconds <= WAIT_LIMIT, ageOk = age <= q.maxAge;
  return { seconds, checkout, normal, slowed: place === "live" ? Math.round(rate * seconds) : 0, age, shopOk, timeOk, ageOk, ok: shopOk && timeOk && ageOk };
}
/** The simplest place that is good enough; the list is in order of extra work to run. */
export const enough = (s: State): Place | null => PLACES.find((p) => result(s, p).ok) ?? null;

export const time = (sec: number) => sec < 1 ? "under 1 s" : sec < 90 ? `${Math.round(sec)} s` : sec < 5400 ? `${Math.round(sec / 60)} min` : `${Math.round(sec / 360) / 10} h`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "size": return { ...s, size: Math.min(SIZES.length - 1, Math.max(0, a.value)) };
    case "sale": return { ...s, sale: a.on };
    case "question": return { ...s, question: a.value };
    case "run": return s.ran.includes(a.place) ? s : { ...s, ran: [...s.ran, a.place], revealed: s.revealed || a.place === "live", runs: s.runs + 1 };
    case "reset": return init();
  }
}
