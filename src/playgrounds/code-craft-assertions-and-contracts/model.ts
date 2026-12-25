// Purpose. After this, the reader can answer: "What does an assertion buy me, where do I put it,
// and when is it the wrong tool?" One rule must hold after every step of a payout job: every cent
// that was collected is in a payout, in the fees or on hold. A check of that rule stops the job
// soon after the step that broke it, and the steps before a passing check are cleared. A bad
// account number is another matter. It comes from a seller and will happen in a correct program.
//
// The model: four steps that really compute payouts from orders, with a planted bug. Assertions
// are the rule above, evaluated on the real numbers after the steps that the reader picks.
//
// Plain data + pure functions, so it can be tested without a browser.

export const STEPS = ["Read the orders", "Add up per seller", "Take the fee", "Hold small payouts"] as const;
export type Slot = 1 | 2 | 3 | 4;
export const SLOTS: Slot[] = [1, 2, 3, 4];

export type Bug = "A" | "B" | "C" | "D" | "E";
export const BUGS: Record<Bug, { step: Slot; what: string }> = {
  A: { step: 1, what: "The last order is read twice." },
  B: { step: 2, what: "A seller with two orders keeps only the second one." },
  C: { step: 3, what: "The fee is taken twice and booked once." },
  D: { step: 4, what: "A small payout is put on hold and paid as well." },
  E: { step: 3, what: "The fee is 1% where the contract says 10%." },
};

export interface Order { seller: string; cents: number }
export const ORDERS: Order[] = [
  { seller: "Lamp Studio", cents: 4000 },
  { seller: "Paper & Ink", cents: 1990 },
  { seller: "Lamp Studio", cents: 2500 },
  { seller: "Tiny Prints", cents: 60 },
  { seller: "North Books", cents: 3000 },
];
/** What the card provider says it collected. The job did not compute this number. */
export const COLLECTED = ORDERS.reduce((a, o) => a + o.cents, 0);
const HOLD_BELOW = 100;

type Money = Record<string, number>;
const sum = (m: Money) => Object.values(m).reduce((a, b) => a + b, 0);

/** The payout job. Returns what is accounted for after each step, and the final payouts. */
export function job(bug: Bug | null): { accounted: number[]; payouts: Money } {
  const accounted: number[] = [];
  const orders = bug === "A" ? [...ORDERS, ORDERS[ORDERS.length - 1]] : ORDERS;
  accounted.push(orders.reduce((a, o) => a + o.cents, 0));

  const gross: Money = {};
  for (const o of orders) gross[o.seller] = (bug === "B" ? 0 : gross[o.seller] ?? 0) + o.cents;
  accounted.push(sum(gross));

  let fees = 0;
  const payouts: Money = {};
  for (const [seller, cents] of Object.entries(gross)) {
    const fee = Math.floor(cents / (bug === "E" ? 100 : 10));
    fees += fee;
    payouts[seller] = cents - (bug === "C" ? 2 * fee : fee);
  }
  accounted.push(sum(payouts) + fees);

  let held = 0;
  for (const [seller, cents] of Object.entries(payouts)) {
    if (cents >= HOLD_BELOW) continue;
    held += cents;
    if (bug !== "D") delete payouts[seller];
  }
  accounted.push(sum(payouts) + fees + held);
  return { accounted, payouts };
}

/** How far the payouts are from the right ones, seller by seller. */
export function wrongBy(payouts: Money): number {
  const right = job(null).payouts;
  return [...new Set([...Object.keys(right), ...Object.keys(payouts)])].reduce((a, s) => a + Math.abs((payouts[s] ?? 0) - (right[s] ?? 0)), 0);
}

export interface Run {
  bug: Bug;
  asserted: Slot[];
  /** Whether the assertions were compiled out for this run. */
  stripped: boolean;
  accounted: number[];
  /** The assertion that stopped the job, if one did. */
  stopped: Slot | null;
  /** The steps the bug can be in, judging only by which assertions passed and failed. */
  suspects: Slot[];
  /** Wrong cents that reached the sellers. */
  sentWrong: number;
}

export function run(bug: Bug, asserts: Slot[], stripped: boolean): Run {
  const { accounted, payouts } = job(bug);
  const active = stripped ? [] : [...asserts].sort();
  const stopped = active.find((k) => accounted[k - 1] !== COLLECTED) ?? null;
  // The books balance with bug E, so a passing check says nothing about it.
  const blind = accounted.every((a) => a === COLLECTED);
  const cleared = blind ? 0 : Math.max(0, ...active.filter((k) => k < (stopped ?? 5)));
  return {
    bug, asserted: [...asserts].sort(), stripped, accounted, stopped,
    suspects: SLOTS.filter((k) => k > cleared && k <= (stopped ?? 4)),
    sentWrong: stopped ? 0 : wrongBy(payouts),
  };
}

/* ---------------- a bad account number ---------------- */

export type Answer = "assert" | "handle";
export interface AccountRun { answer: Answer; stripped: boolean; paid: number; waiting: number; bad: number }
/** One of the three payouts has an account number that the seller mistyped. */
export const PAYOUTS = Object.keys(job(null).payouts).length;
export function badAccount(answer: Answer, stripped: boolean): AccountRun {
  if (answer === "handle") return { answer, stripped, paid: PAYOUTS - 1, waiting: 1, bad: 0 };
  return stripped
    ? { answer, stripped, paid: PAYOUTS - 1, waiting: 0, bad: 1 }
    : { answer, stripped, paid: 0, waiting: PAYOUTS, bad: 0 };
}

/* ---------------- the session ---------------- */

export interface State { bug: Bug; asserts: Slot[]; stripped: boolean; last: Run | null; runs: Run[]; account: AccountRun | null }
export const init = (): State => ({ bug: "A", asserts: [], stripped: false, last: null, runs: [], account: null });

export type Action =
  | { type: "bug"; bug: Bug }
  | { type: "assert"; slot: Slot }
  | { type: "strip" }
  | { type: "run" }
  | { type: "account"; answer: Answer }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "bug": return { ...s, bug: a.bug, last: null };
    case "assert": return { ...s, asserts: s.asserts.includes(a.slot) ? s.asserts.filter((k) => k !== a.slot) : [...s.asserts, a.slot].sort(), last: null };
    case "strip": return { ...s, stripped: !s.stripped, last: null, account: null };
    case "run": {
      const last = run(s.bug, s.asserts, s.stripped);
      return { ...s, last, runs: [...s.runs, last] };
    }
    case "account": return { ...s, account: badAccount(a.answer, s.stripped) };
    case "reset": return init();
  }
}

export const money = (cents: number) => (cents / 100).toFixed(2);
