// Resilience playground: a checkout page with six dependencies and a switch for each.
//
// After this, the reader can answer: "What should this page do when that service is down, and how
// do I know that it really does it?"
// Core insight: there is no single right answer for a failed dependency. An old price is useful, a
// missing suggestion is invisible, and a missing payment must stop the order. Decide for each one,
// and then switch it off, because a fallback that has never run is only a plan.
//
// Assumed, not measured: each dependency is down for half an hour in which 100 orders would have
// come in, and the losses below. Pure and deterministic.

export type Dep = "price" | "stock" | "payment" | "delivery" | "points" | "suggestions";
/** what the page does without the dependency: an error, the last good copy, or the page without that part */
export type Plan = "error" | "copy" | "omit";
export const PLANS: Plan[] = ["error", "copy", "omit"];
export const ORDERS = 100;

export interface Outcome { page: boolean; lost: number; wrong: number; text: string }
interface Info {
  id: Dep; name: string; shipped: Plan;
  /** a fallback was written down for this one */
  written: boolean;
  outcomes: Record<Plan, Outcome>;
  /** why the written fallback does not work, and what repairs it */
  bug?: { plan: Plan; text: string; fix: string };
}
const down = (text: string): Outcome => ({ page: false, lost: ORDERS, wrong: 0, text });
const page = (lost: number, wrong: number, text: string): Outcome => ({ page: true, lost, wrong, text });

export const DEPS: Info[] = [
  {
    id: "price", name: "Prices", shipped: "copy", written: true,
    outcomes: {
      error: down("No page, no orders."),
      copy: page(2, 0, "The page shows prices from a few minutes ago. Two prices had changed, and those customers left when they were told."),
      omit: page(100, 0, "The page loads without a total. Nobody can pay an amount that is not there."),
    },
    bug: { plan: "copy", text: "The copy is kept inside the price service, so it went down too.", fix: "Keep the copy on the checkout servers" },
  },
  {
    id: "stock", name: "Stock", shipped: "error", written: false,
    outcomes: {
      error: down("No page, no orders, although nearly everything was in stock."),
      copy: page(0, 3, "The page shows the stock of a few minutes ago. Three orders were for items that had just sold out."),
      omit: page(0, 8, "The page says nothing about stock. Eight orders were for items that were long gone."),
    },
  },
  {
    id: "payment", name: "Card payment", shipped: "error", written: false,
    outcomes: {
      error: down("The customer is told that paying does not work now, and the cart is kept."),
      copy: page(0, 100, "The page repeats an old \"approved\". 100 orders ship and nobody has paid."),
      omit: page(0, 100, "The page skips the payment. 100 orders ship and nobody has paid."),
    },
  },
  {
    id: "delivery", name: "Delivery date", shipped: "omit", written: true,
    outcomes: {
      error: down("No page, no orders, for want of a date."),
      copy: page(0, 10, "The page shows dates from before the outage. Ten of them could not be kept."),
      omit: page(4, 0, "The page says that the date follows by email. Four customers did not want to wait for it."),
    },
    bug: { plan: "omit", text: "The page template formats the date without checking that there is one. It crashed.", fix: "Handle the missing date in the template" },
  },
  {
    id: "points", name: "Loyalty points", shipped: "omit", written: true,
    outcomes: {
      error: down("No page, no orders, because of a bonus program."),
      copy: page(0, 5, "The page shows an old balance. Five customers spent points they no longer had."),
      omit: page(1, 0, "The points box is gone. One customer wanted to use points and left."),
    },
  },
  {
    id: "suggestions", name: "Suggestions", shipped: "omit", written: true,
    outcomes: {
      error: down("No page, no orders, because of a row of suggestions."),
      copy: page(0, 0, "The page shows the suggestions of an hour ago. Nobody can tell."),
      omit: page(0, 0, "The row of suggestions is missing. Nobody can tell."),
    },
  },
];
export const info = (d: Dep) => DEPS.find((x) => x.id === d)!;

export interface State {
  plans: Record<Dep, Plan>;
  /** the dependency that is switched off now */
  off: Dep | null;
  /** switched off at least once with the plan it has now */
  tested: Dep[];
  fixed: Dep[];
  /** written fallbacks tried as they were shipped */
  tried: Dep[];
  prediction: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "switch"; dep: Dep }
  | { type: "plan"; dep: Dep; plan: Plan }
  | { type: "fix"; dep: Dep }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  plans: Object.fromEntries(DEPS.map((d) => [d.id, d.shipped])) as Record<Dep, Plan>,
  off: null, tested: [], fixed: [], tried: [], prediction: null, revealed: false,
});

export const broken = (s: State, d: Dep) => info(d).bug?.plan === s.plans[d] && !s.fixed.includes(d);
export const planned = (s: State, d: Dep): Outcome => info(d).outcomes[s.plans[d]];
/** What happens when the dependency is down. A broken fallback ends in an error page, whatever the plan says. */
export const actual = (s: State, d: Dep): Outcome => (broken(s, d) ? down(info(d).bug!.text) : planned(s, d));

/** Each dependency down for half an hour, one after another. */
export function total(s: State, of: (s: State, d: Dep) => Outcome = actual) {
  return DEPS.reduce((t, d) => { const o = of(s, d.id); return { lost: t.lost + o.lost, wrong: t.wrong + o.wrong }; }, { lost: 0, wrong: 0 });
}

const include = (list: Dep[], d: Dep) => (list.includes(d) ? list : [...list, d]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "plan":
      if (s.plans[a.dep] === a.plan) return s;
      return { ...s, plans: { ...s.plans, [a.dep]: a.plan }, tested: s.tested.filter((d) => d !== a.dep), off: s.off === a.dep ? null : s.off };
    case "fix": // only what a test has shown can be repaired
      if (!broken(s, a.dep) || !s.tested.includes(a.dep)) return s;
      return { ...s, fixed: include(s.fixed, a.dep), tested: s.tested.filter((d) => d !== a.dep), off: s.off === a.dep ? null : s.off };
    case "switch": {
      if (s.off === a.dep) return { ...s, off: null };
      const { written, shipped } = info(a.dep);
      const tried = written && s.plans[a.dep] === shipped ? include(s.tried, a.dep) : s.tried;
      const tested = include(s.tested, a.dep);
      return { ...s, off: a.dep, tested, tried, revealed: s.revealed || tested.length === DEPS.length || tried.length === DEPS.filter((d) => d.written).length };
    }
  }
}
