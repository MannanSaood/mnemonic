// Purpose. After this, the reader can answer: "Should this test check the returned value, the state
// afterwards, or the calls that were made, and what does each choice cost me?"
//
// The model: pay(order) uses up a customer's store credit, soonest expiry first, and charges the
// card for the rest. Three suites test it. Each has the same two cases (a $12 order and a $40
// order) and differs only in what it looks at: the returned value, the state, or the calls.
//
// Everything is executed. The reader's change is switched on in pay() below, each suite runs it
// against its own doubles, and a test is red only if its own comparison fails. Nothing in this file
// says which suite "should" fail.
//
// Each suite has one tuning switch, and each switch is a real change:
//   value: pay() returns the two totals, or the whole plan (which credit, how much, what to charge)
//   state: the suite reads the store's private rows, or asks the public left(id)
//   calls: the suite lists every call, or only the card charge, which is the one that leaves the system
//
// Plain state + a pure step function, so it can be tested without a browser.

export type RefactorId = "batch" | "skip" | "filter" | "rows" | "loop";
export type BugId = "expired" | "newest" | "whole" | "unsaved" | "full";
export type ChangeId = RefactorId | BugId;
export const REFACTORS: RefactorId[] = ["batch", "skip", "filter", "rows", "loop"];
export const BUGS: BugId[] = ["expired", "newest", "whole", "unsaved", "full"];
export const CHANGES: Record<ChangeId, { title: string; what: string }> = {
  batch: { title: "Save all credit in one call", what: "One takeAll call replaces a take call for every credit. The same money is taken." },
  skip: { title: "Skip credits that are not needed", what: "pay used to call take with $0.00 for them. That did nothing, so the call is gone." },
  filter: { title: "Let the store leave out expired credit", what: "pay calls usable(today) and no longer filters the list itself." },
  rows: { title: "Store what was used, not what is left", what: "The store keeps used amounts inside. left(id) still gives the same answer." },
  loop: { title: "Rewrite the loop as a reduce", what: "Same arithmetic, written another way." },
  expired: { title: "Expired credit is accepted", what: "The expiry check is lost, so old credit can be spent." },
  newest: { title: "Latest expiry is used first", what: "The sort order is reversed. Customers lose the credit that is about to expire." },
  whole: { title: "A credit is always used up", what: "A $10 credit used for $7 is emptied. The customer loses $3." },
  unsaved: { title: "The credit is never saved as used", what: "The answer is right and nothing is stored, so the same credit can be spent again." },
  full: { title: "The card is charged the full amount", what: "The answer is right, and the gateway is asked for the whole order." },
};

// ---------------------------------------------------------------- the code under test

export interface Credit { id: string; cents: number; expires: number }
export interface Take { id: string; cents: number }
export interface Outcome { fromCredit: number; toCard: number; take?: Take[] }

/** Today is day 100. C is expired. */
export const TODAY = 100;
export const CREDITS: Credit[] = [
  { id: "A", cents: 500, expires: 103 },
  { id: "B", cents: 1000, expires: 130 },
  { id: "C", cents: 800, expires: 90 },
  { id: "D", cents: 2000, expires: 190 },
];
export const ORDERS = [1200, 4000] as const;

/** An in-memory credit store that records the calls it gets. */
class Store {
  calls: string[] = [];
  /** Private: the shape a refactoring is free to change. */
  rows: { id: string; left?: number; used?: number }[];
  usedShape: boolean;
  constructor(usedShape: boolean) {
    this.usedShape = usedShape;
    this.rows = CREDITS.map((c) => (usedShape ? { id: c.id, used: 0 } : { id: c.id, left: c.cents }));
  }
  left(id: string): number {
    const r = this.rows.find((x) => x.id === id)!;
    return r.left ?? CREDITS.find((c) => c.id === id)!.cents - r.used!;
  }
  private put(t: Take) {
    const r = this.rows.find((x) => x.id === t.id)!;
    if (this.usedShape) r.used! += t.cents; else r.left! -= t.cents;
  }
  list(): Credit[] { this.calls.push("list()"); return CREDITS.map((c) => ({ ...c })); }
  usable(day: number): Credit[] { this.calls.push("usable(today)"); return CREDITS.filter((c) => c.expires >= day).map((c) => ({ ...c })); }
  take(t: Take) { this.calls.push(`take(${t.id}, ${money(t.cents)})`); this.put(t); }
  takeAll(ts: Take[]) { this.calls.push(`takeAll(${ts.map((t) => `${t.id} ${money(t.cents)}`).join(", ")})`); ts.forEach((t) => this.put(t)); }
}

class Card {
  calls: string[] = [];
  charge(cents: number) { this.calls.push(`charge(${money(cents)})`); }
}

export const money = (c: number) => `$${(c / 100).toFixed(2)}`;

function pay(total: number, store: Store, card: Card, change: ChangeId | null, plan: boolean): Outcome {
  let credits = change === "filter" ? store.usable(TODAY) : store.list();
  if (change !== "filter" && change !== "expired") credits = credits.filter((c) => c.expires >= TODAY);
  credits.sort((a, b) => (change === "newest" ? b.expires - a.expires : a.expires - b.expires));

  const takes: Take[] = [];
  let covered = 0;
  if (change === "loop") {
    covered = credits.reduce((sum, c) => {
      const cents = Math.min(c.cents, total - sum);
      takes.push({ id: c.id, cents });
      return sum + cents;
    }, 0);
  } else {
    for (const c of credits) {
      const cents = Math.min(c.cents, total - covered);
      takes.push({ id: c.id, cents: change === "whole" && cents > 0 ? c.cents : cents });
      covered += cents;
    }
  }
  const used = takes.filter((t) => t.cents > 0);
  const toCard = total - covered;

  if (change === "batch") store.takeAll(used);
  else if (change !== "unsaved") for (const t of change === "skip" ? used : takes) store.take(t);
  const charge = change === "full" ? total : toCard;
  if (charge > 0) card.charge(charge);

  return plan ? { fromCredit: covered, toCard, take: used } : { fromCredit: covered, toCard };
}

// ---------------------------------------------------------------- the three suites

export type Style = "value" | "state" | "calls";
export const STYLES: Style[] = ["value", "state", "calls"];
export interface Tuning { value: boolean; state: boolean; calls: boolean }
export const STYLE: Record<Style, { name: string; looks: string; loose: string; tuned: string }> = {
  value: { name: "Returned value", looks: "Compares what pay returns.", loose: "pay returns two totals", tuned: "pay returns the whole plan" },
  state: { name: "State afterwards", looks: "Compares what is left in the store.", loose: "reads the private rows", tuned: "asks left(id)" },
  calls: { name: "Calls made", looks: "Compares the calls the doubles recorded.", loose: "lists every call", tuned: "lists only the card charge" },
};

/** What the suite writes down when it looks at one run of pay(). */
function look(style: Style, total: number, change: ChangeId | null, tuned: boolean, plan: boolean): string {
  const store = new Store(change === "rows"), card = new Card();
  const out = pay(total, store, card, change, plan);
  if (style === "value") {
    const totals = `credit ${money(out.fromCredit)}, card ${money(out.toCard)}`;
    return out.take ? `${out.take.map((t) => `${t.id} ${money(t.cents)}`).join(", ")}; card ${money(out.toCard)}` : totals;
  }
  if (style === "state") {
    if (tuned) return CREDITS.map((c) => `${c.id} ${money(store.left(c.id))}`).join(", ");
    return store.rows.map((r) => `${r.id}.left=${r.left === undefined ? "missing" : money(r.left)}`).join(", ");
  }
  const calls = tuned ? card.calls : [...store.calls, ...card.calls];
  return calls.length ? calls.join(", ") : "no calls";
}

export interface Check { order: number; want: string; got: string; red: boolean }
export interface SuiteRun { style: Style; checks: Check[]; red: boolean }

/** Run one suite against pay() with one change switched on. Expected values are what today's code gives. */
export function runSuite(style: Style, change: ChangeId | null, t: Tuning): SuiteRun {
  const checks = ORDERS.map((order) => {
    const want = look(style, order, null, t[style], t.value);
    const got = look(style, order, change, t[style], t.value);
    return { order, want, got, red: want !== got };
  });
  return { style, checks, red: checks.some((c) => c.red) };
}

export const runAll = (change: ChangeId | null, t: Tuning) => STYLES.map((s) => runSuite(s, change, t));

// ---------------------------------------------------------------- state

export const PREDICT_ANSWER: Style = "calls";
export interface State { active: ChangeId | null; tried: ChangeId[]; tuning: Tuning; predict: Style | null }
export type Action =
  | { type: "apply"; change: ChangeId }
  | { type: "revert" }
  | { type: "tune"; style: Style }
  | { type: "predict"; value: Style }
  | { type: "reset" };

export const init = (): State => ({ active: null, tried: [], tuning: { value: false, state: false, calls: false }, predict: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "revert": return { ...s, active: null };
    case "predict": return predictRevealed(s) ? s : { ...s, predict: a.value };
    case "tune": return { ...s, tuning: { ...s.tuning, [a.style]: !s.tuning[a.style] } };
    case "apply": return { ...s, active: s.active === a.change ? null : a.change, tried: s.tried.includes(a.change) ? s.tried : [...s.tried, a.change] };
  }
}

export const isRefactor = (c: ChangeId): c is RefactorId => (REFACTORS as ChangeId[]).includes(c);
export const predictRevealed = (s: State) => REFACTORS.every((r) => s.tried.includes(r));

export interface Score { refactors: number; bugs: number; alarms: Record<Style, number>; missed: Record<Style, number>; missedByAll: number }

/** Counts over everything tried so far, re-run with the current tuning. */
export function score(s: State): Score {
  const out: Score = { refactors: 0, bugs: 0, alarms: { value: 0, state: 0, calls: 0 }, missed: { value: 0, state: 0, calls: 0 }, missedByAll: 0 };
  for (const c of s.tried) {
    const runs = runAll(c, s.tuning);
    if (isRefactor(c)) out.refactors++; else { out.bugs++; if (!runs.some((r) => r.red)) out.missedByAll++; }
    for (const r of runs) {
      if (isRefactor(c)) { if (r.red) out.alarms[r.style]++; } else if (!r.red) out.missed[r.style]++;
    }
  }
  return out;
}

/** The one-line why, from the reader's own counts. */
export function takeaway(s: State): string {
  const k = score(s);
  const alarms = k.alarms.value + k.alarms.state + k.alarms.calls;
  if (k.refactors < REFACTORS.length) return "Keep going until all five harmless changes are tried.";
  if (k.bugs < BUGS.length) return "False alarms are half of the story. Plant the five bugs and see what each suite overlooks.";
  if (alarms === 0 && k.missedByAll === 0)
    return "No false alarms, and every bug is seen by at least one suite. The returned plan carries the decisions, one look at the state shows they were saved, and one call check covers the money that leaves the system.";
  if (alarms > 0) return "The more of the inside a suite can name, the more harmless changes can break it. Use the switches under the suites so that each one names less.";
  return "No false alarms are left, but a bug gets past all three suites.";
}
