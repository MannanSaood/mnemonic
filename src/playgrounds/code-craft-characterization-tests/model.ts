// Purpose. After this, the reader can answer: "Nobody understands this function and I have to
// change it. Which cases do I write down first, and what will they miss?" Record what it does now,
// right or wrong. A refactoring that changes a recorded case goes red. One that changes a case
// nobody recorded ships in silence, even when the recorded cases ran every line.
//
// The model: a late-fee function that really runs, and a tidied version of it with three small
// differences. The reader picks invoices to record, runs the recorded cases against the tidied
// version, puts back what the red cases point at, and ships. Then the whole table is compared.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Plan = "monthly" | "annual";
export interface Case { plan: Plan; days: number; amount: number } // amount in whole dollars
export const DAYS = [1, 3, 4, 10, 30, 31, 60];
export const AMOUNTS = [0, 100, 250, 1000, 4000];
export const PLANS: Plan[] = ["monthly", "annual"];
export const id = (c: Case) => `${c.plan}/${c.days}/${c.amount}`;
export const TABLE: Case[] = PLANS.flatMap((plan) => DAYS.flatMap((days) => AMOUNTS.map((amount) => ({ plan, days, amount }))));

/* ---------------- the function, before and after the tidying ---------------- */

export type Slip = "grace" | "minimum" | "zero";
export const SLIPS: Slip[] = ["grace", "minimum", "zero"];
export const SLIP: Record<Slip, { title: string; was: string; now: string; hurt: string }> = {
  grace: { title: "Days of grace", was: "if (days <= 3) return 0", now: "if (days < 3) return 0", hurt: "Invoices paid on day 3 are charged a fee." },
  minimum: { title: "Order of the steps", was: "minimum, then double, then half", now: "double, then half, then minimum", hurt: "Small late invoices get a different fee." },
  zero: { title: "Empty invoices", was: "no special case", now: "if (amount === 0) return 0", hurt: "Invoices of 0.00 stop getting the 5.00 fee. That may be what everybody wants, but nobody decided it." },
};

const MIN = 500;
/** The late fee in cents. `slips` are the differences the tidied version still has. */
export function fee(c: Case, slips: Slip[] = []): number {
  const cents = c.amount * 100;
  if (slips.includes("zero") && cents === 0) return 0;
  if (slips.includes("grace") ? c.days < 3 : c.days <= 3) return 0;
  let f = Math.floor((cents * 2) / 100);
  if (!slips.includes("minimum") && f < MIN) f = MIN;
  if (c.days > 30) f *= 2;
  if (c.plan === "annual") f = Math.floor(f / 2);
  if (slips.includes("minimum") && f < MIN) f = MIN;
  return f;
}

/** Lines of the original with something to run: grace return, percentage, minimum, double, half. */
export const LINES = 5;
export function linesRun(cases: Case[]): number {
  const hit = new Set<string>();
  for (const c of cases) {
    if (c.days <= 3) { hit.add("grace"); continue; }
    hit.add("percent");
    if (c.amount * 2 < MIN) hit.add("minimum");
    if (c.days > 30) hit.add("double");
    if (c.plan === "annual") hit.add("half");
  }
  return hit.size;
}

export const differs = (c: Case, slips: Slip[]) => fee(c) !== fee(c, slips);
/** Which of the remaining differences a changed case points at. */
export const culprits = (c: Case, slips: Slip[]) => slips.filter((s) => fee(c, slips) !== fee(c, slips.filter((x) => x !== s)));

/* ---------------- the session ---------------- */

export interface State {
  plan: Plan;
  recorded: string[];
  last: string | null;
  slips: Slip[];
  /** Red cases from the last run, or null when the current code has not been run. */
  red: string[] | null;
  /** How many cases were recorded when the first run was made. */
  firstRun: { cases: number; red: number; lines: number } | null;
  fixed: Slip[];
  shipped: boolean;
}
export const init = (): State => ({
  plan: "monthly", recorded: [], last: null, slips: [...SLIPS], red: null, firstRun: null, fixed: [], shipped: false,
});

const byId = new Map(TABLE.map((c) => [id(c), c]));
export const casesOf = (s: State) => s.recorded.map((k) => byId.get(k)!);
export const get = (key: string) => byId.get(key)!;

export type Action =
  | { type: "plan"; plan: Plan }
  | { type: "record"; key: string }
  | { type: "example"; which: "lines" | "edges" }
  | { type: "run" }
  | { type: "restore"; slip: Slip }
  | { type: "ship" }
  | { type: "reset" };

/** One case per line of the function, all of them comfortable. */
export const LINE_CASES = ["monthly/1/1000", "monthly/10/1000", "monthly/10/100", "monthly/60/1000", "annual/10/1000"];
/** Cases on both sides of each limit. */
export const EDGE_CASES = ["monthly/3/1000", "monthly/4/1000", "monthly/30/250", "monthly/31/250", "annual/10/100", "monthly/10/0"];

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "plan") return { ...s, plan: a.plan };
  if (s.shipped) return s;
  switch (a.type) {
    case "record": {
      if (!byId.has(a.key)) return s;
      const on = s.recorded.includes(a.key);
      return { ...s, recorded: on ? s.recorded.filter((k) => k !== a.key) : [...s.recorded, a.key], last: on ? null : a.key, red: null };
    }
    case "example": {
      const add = (a.which === "lines" ? LINE_CASES : EDGE_CASES).filter((k) => !s.recorded.includes(k));
      return add.length ? { ...s, recorded: [...s.recorded, ...add], last: add[add.length - 1], red: null } : s;
    }
    case "run": {
      if (!s.recorded.length) return s;
      const red = s.recorded.filter((k) => differs(byId.get(k)!, s.slips));
      return { ...s, red, firstRun: s.firstRun ?? { cases: s.recorded.length, red: red.length, lines: linesRun(casesOf(s)) } };
    }
    case "restore":
      return pointed(s).includes(a.slip) ? { ...s, slips: s.slips.filter((x) => x !== a.slip), fixed: [...s.fixed, a.slip], red: null } : s;
    case "ship":
      return s.red === null ? s : { ...s, shipped: true };
  }
}

/** The differences that the red cases of the last run point at. */
export const pointed = (s: State): Slip[] => SLIPS.filter((x) => (s.red ?? []).some((k) => culprits(byId.get(k)!, s.slips).includes(x)));
/** Everything in the table that the shipped version does differently. */
export const escaped = (s: State) => TABLE.filter((c) => differs(c, s.slips));
export const money = (cents: number) => (cents / 100).toFixed(2);
