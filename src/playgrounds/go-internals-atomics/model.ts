// A pricing plan has a rate and a fixed part. A finance job replaces the plan while a payment is
// reading it. The reader runs the four lines in any order and sees which fee the payment gets.
//
// Purpose. After this, the reader can answer: "Every field is atomic. Why can a request still see
// half a change, and what do I have to do on both sides to stop it?" An atomic protects one word.
// Swap one pointer to a finished plan, and load that pointer once per request.
//
// Every Go atomic access takes part in one order that all goroutines agree on, so for the atomic
// designs the six interleavings below are all that can happen. The in-place design has plain
// writes, which is a data race. There the six orders show that it is broken, not all the ways.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Design = "fields" | "reversed" | "pointer" | "twice" | "inplace";
export const DESIGNS: Design[] = ["fields", "reversed", "pointer", "twice", "inplace"];
export const NAMES: Record<Design, string> = {
  fields: "two atomics", reversed: "stores swapped", pointer: "one pointer", twice: "loaded twice", inplace: "changed in place",
};
/** w = the finance job runs its next line, r = the payment runs its next line. */
export type Who = "w" | "r";
export type Guess = "whole" | "mixed";
export const ANSWER: Guess = "mixed";

export interface Plan { rate: number; fixed: number }
export const OLD: Plan = { rate: 290, fixed: 30 };
export const NEW: Plan = { rate: 340, fixed: 0 };
export const AMOUNTS = [1000, 4000, 20000] as const;
export type Amount = (typeof AMOUNTS)[number];

/** Same integer arithmetic as the Go code: cents * rate / 10_000 + fixed. */
export const fee = (amount: number, p: Plan) => Math.floor((amount * p.rate) / 10_000) + p.fixed;

export const writer = (d: Design): [string, string] => ({
  fields: ["rateBps.Store(340)", "fixedCents.Store(0)"],
  reversed: ["fixedCents.Store(0)", "rateBps.Store(340)"],
  pointer: ["next := &Plan{340, 0}", "current.Store(next)"],
  twice: ["next := &Plan{340, 0}", "current.Store(next)"],
  inplace: ["current.Load().RateBps = 340", "current.Load().FixedCents = 0"],
} as Record<Design, [string, string]>)[d];

export const reader = (d: Design): [string, string] => ({
  fields: ["rate := rateBps.Load()", "fixed := fixedCents.Load()"],
  reversed: ["rate := rateBps.Load()", "fixed := fixedCents.Load()"],
  pointer: ["p := current.Load(); rate := p.RateBps", "fixed := p.FixedCents"],
  twice: ["rate := current.Load().RateBps", "fixed := current.Load().FixedCents"],
  inplace: ["p := current.Load(); rate := p.RateBps", "fixed := p.FixedCents"],
} as Record<Design, [string, string]>)[d];

export interface Mem {
  /** What a reader finds now: the fields, or the plan that the pointer leads to. */
  now: Plan;
  /** A plan that is built but not yet stored. */
  built: Plan | null;
  /** The plan the payment holds, for the designs that keep the pointer. */
  held: Plan | null;
  rate: number | null;
  fixed: number | null;
}

/** Run the lines in the given order. Extra steps past the second line of a side are ignored. */
export function play(d: Design, order: Who[]): Mem {
  let now: Plan = { ...OLD };
  const m = { built: null as Plan | null, held: null as Plan | null, rate: null as number | null, fixed: null as number | null };
  let w = 0, r = 0;
  for (const who of order) {
    if (who === "w") {
      const n = w++;
      if (n > 1) continue;
      if (d === "pointer" || d === "twice") {
        if (n === 0) m.built = { ...NEW };
        else { now = m.built!; m.built = null; }
      } else {
        const rateNow = (n === 0) !== (d === "reversed");
        if (rateNow) now.rate = NEW.rate; else now.fixed = NEW.fixed;
      }
    } else {
      const n = r++;
      if (n > 1) continue;
      const keeps = d === "pointer" || d === "inplace";
      if (n === 0) { m.rate = now.rate; if (keeps) m.held = now; }
      else m.fixed = (keeps ? m.held! : now).fixed;
    }
  }
  return { now, ...m };
}

/** The six ways to interleave two lines with two lines. */
export const ORDERS: Who[][] = ["rrww", "rwrw", "rwwr", "wrrw", "wrwr", "wwrr"].map((s) => s.split("") as Who[]);

export type Kind = "old" | "new" | "mixed";
export interface Outcome { kind: Kind; plan: Plan; cents: number }
export function outcome(d: Design, order: Who[], amount: number): Outcome | null {
  const m = play(d, order);
  if (m.rate === null || m.fixed === null) return null;
  const plan = { rate: m.rate, fixed: m.fixed };
  const is = (p: Plan) => p.rate === plan.rate && p.fixed === plan.fixed;
  return { kind: is(OLD) ? "old" : is(NEW) ? "new" : "mixed", plan, cents: fee(amount, plan) };
}
export const mixedOrders = (d: Design) => ORDERS.filter((o) => outcome(d, o, 1000)!.kind === "mixed").length;

export interface State {
  design: Design;
  amount: Amount;
  guess: Guess | null;
  order: Who[];
  /** Designs for which the reader has seen all six orders. */
  tried: Design[];
  /** The reader has finished at least one payment. */
  played: boolean;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "design"; design: Design }
  | { type: "amount"; amount: Amount }
  | { type: "run"; who: Who }
  | { type: "replay"; order: Who[] }
  | { type: "again" }
  | { type: "all" }
  | { type: "reset" };

export const init = (): State => ({ design: "fields", amount: 4000, guess: null, order: [], tried: [], played: false });
export const left = (s: State, who: Who) => 2 - s.order.filter((o) => o === who).length;
const paid = (order: Who[]) => order.filter((o) => o === "r").length === 2;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.played ? s : { ...s, guess: a.guess };
    case "design": return { ...s, design: a.design, order: [] };
    case "amount": return { ...s, amount: a.amount };
    case "run": {
      if (left(s, a.who) === 0) return s;
      const order = [...s.order, a.who];
      return { ...s, order, played: s.played || paid(order) };
    }
    case "replay": return { ...s, order: [...a.order], played: true };
    case "again": return { ...s, order: [] };
    case "all": return { ...s, played: true, tried: s.tried.includes(s.design) ? s.tried : [...s.tried, s.design] };
    case "reset": return init();
  }
}
