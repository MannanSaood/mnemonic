// Purpose. After this, the reader can answer: "I have ten hours for tests. Which code gets them,
// which code gets none, and what do I do with code that is important and hard to test?"
//
// The model: the nine pieces of a subscription billing service. Each piece has
//   - paths: the different ways through it. Each path has one bug waiting, with a price
//   - collaborators: the things a test has to set up before it can run the piece
// A test covers the next most expensive path of its piece. It costs 10 minutes, plus 20 minutes for
// every collaborator. Shipping adds up the price of every path without a test.
// One piece, RenewSubscription, is important and has five collaborators. The reader may split it,
// which takes two hours, into a decision with no collaborators and a thin job with all five.
//
// The prices and minutes are example figures, chosen to show how the reasoning goes.

export type PieceId = "renew" | "decide" | "job" | "prorate" | "total" | "retry" | "change" | "webhook" | "row" | "name" | "label";
export type Quadrant = "core" | "both" | "trivial" | "coordinator";
export interface Piece { id: PieceId; name: string; what: string; losses: number[]; collaborators: number; quadrant: Quadrant }

const P: Piece[] = [
  { id: "renew", name: "RenewSubscription", what: "Decides what happens after a charge, and does it", losses: [9000, 6000, 5000, 4000, 3000, 2000, 1500, 1000], collaborators: 5, quadrant: "both" },
  { id: "decide", name: "decideRenewal", what: "Renew, grace period or cancel", losses: [6000, 5000, 4000, 4000, 3000, 2000, 1500, 1000], collaborators: 0, quadrant: "core" },
  { id: "job", name: "RenewalJob", what: "Loads, charges, saves, emails", losses: [5000], collaborators: 5, quadrant: "coordinator" },
  { id: "prorate", name: "prorate", what: "Credit when a plan changes mid-month", losses: [5000, 4000, 3000, 2500, 2000, 1500, 1000, 500], collaborators: 0, quadrant: "core" },
  { id: "total", name: "invoiceTotal", what: "Discounts, then tax, then rounding", losses: [4000, 3000, 2000, 1500, 1000, 500], collaborators: 0, quadrant: "core" },
  { id: "retry", name: "retryDates", what: "When to try a failed card again", losses: [2000, 1500, 800, 400], collaborators: 0, quadrant: "core" },
  { id: "change", name: "ChangePlanHandler", what: "Request in, service call, response out", losses: [3000, 500], collaborators: 4, quadrant: "coordinator" },
  { id: "webhook", name: "PaymentWebhook", what: "Passes provider events to the service", losses: [2500, 400], collaborators: 4, quadrant: "coordinator" },
  { id: "row", name: "toInvoiceRow", what: "Copies six fields", losses: [30], collaborators: 0, quadrant: "trivial" },
  { id: "name", name: "fullName", what: "First name, space, last name", losses: [20], collaborators: 0, quadrant: "trivial" },
  { id: "label", name: "planLabel", what: "Plan id to display text", losses: [10], collaborators: 0, quadrant: "trivial" },
];
export const PIECE = Object.fromEntries(P.map((p) => [p.id, p])) as Record<PieceId, Piece>;
export const BUDGET = 600;
export const SPLIT_MINUTES = 120;
export const minutesPerTest = (p: Piece) => 10 + 20 * p.collaborators;

export type Tests = Partial<Record<PieceId, number>>;
export interface Plan { tests: Tests; split: boolean }
export const pieces = (split: boolean) => P.filter((p) => (split ? p.id !== "renew" : p.id !== "decide" && p.id !== "job"));
export const count = (plan: Plan, id: PieceId) => plan.tests[id] ?? 0;
export const spent = (plan: Plan) =>
  (plan.split ? SPLIT_MINUTES : 0) + pieces(plan.split).reduce((n, p) => n + count(plan, p.id) * minutesPerTest(p), 0);
export const lostIn = (plan: Plan, p: Piece) => p.losses.slice(count(plan, p.id)).reduce((a, b) => a + b, 0);
export const AT_RISK = pieces(false).reduce((n, p) => n + p.losses.reduce((a, b) => a + b, 0), 0);
export const testCount = (plan: Plan) => pieces(plan.split).reduce((n, p) => n + count(plan, p.id), 0);

export interface Outcome { plan: Plan; lost: number; minutes: number; tests: number; worst: PieceId }
export function ship(plan: Plan): Outcome {
  const ps = pieces(plan.split);
  const worst = ps.reduce((w, p) => (lostIn(plan, p) > lostIn(plan, w) ? p : w), ps[0]);
  return { plan: { split: plan.split, tests: { ...plan.tests } }, lost: ps.reduce((n, p) => n + lostIn(plan, p), 0), minutes: spent(plan), tests: testCount(plan), worst: worst.id };
}

/** Same number of tests everywhere: go round the pieces, adding one each time, until time runs out. */
export function spreadEvenly(): Plan {
  const plan: Plan = { tests: {}, split: false };
  for (let added = true; added;) {
    added = false;
    for (const p of pieces(false)) {
      if (count(plan, p.id) >= p.losses.length || spent(plan) + minutesPerTest(p) > BUDGET) continue;
      plan.tests[p.id] = count(plan, p.id) + 1;
      added = true;
    }
  }
  return plan;
}
/** The riskiest piece first, as it stands, then whatever still fits. */
export const riskiestFirst = (): Plan => ({ split: false, tests: { renew: 5, prorate: 5 } });
export const PRESETS: { id: string; label: string; plan: () => Plan }[] = [
  { id: "even", label: "Spread evenly", plan: spreadEvenly },
  { id: "risk", label: "Riskiest first, as it is", plan: riskiestFirst },
];

/** The least money any plan can lose inside the budget. Used by the tests. */
export function optimum(split: boolean): Outcome {
  const ps = pieces(split), room = (BUDGET - (split ? SPLIT_MINUTES : 0)) / 10;
  let best: { saved: number; tests: Tests }[] = Array.from({ length: room + 1 }, () => ({ saved: 0, tests: {} }));
  for (const p of ps) {
    const cost = minutesPerTest(p) / 10;
    best = best.map((_, r) => {
      let top = best[r], saved = 0;
      for (let k = 1; k <= p.losses.length && k * cost <= r; k++) {
        saved += p.losses[k - 1];
        const from = best[r - k * cost];
        if (from.saved + saved > top.saved) top = { saved: from.saved + saved, tests: { ...from.tests, [p.id]: k } };
      }
      return top;
    });
  }
  return ship({ split, tests: best[room].tests });
}

// ---------------------------------------------------------------- state

export type Predict = "asis" | "split" | "even";
export const PREDICT_ANSWER: Predict = "split";
/** The challenge: lose less than this. */
export const GOAL = 5000;
export interface State { plan: Plan; shipped: Outcome | null; history: Outcome[]; predict: Predict | null }
export type Action =
  | { type: "add"; piece: PieceId; by: 1 | -1 }
  | { type: "split"; on: boolean }
  | { type: "preset"; plan: Plan }
  | { type: "ship" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ plan: { tests: {}, split: false }, shipped: null, history: [], predict: null });
export const canAdd = (plan: Plan, p: Piece) => count(plan, p.id) < p.losses.length && spent(plan) + minutesPerTest(p) <= BUDGET;
/** Splitting needs two hours that are not spent yet. Tests of the unsplit piece are thrown away. */
export const canSplit = (plan: Plan) => !plan.split && spent({ split: true, tests: plan.tests }) <= BUDGET;

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "preset": return { ...st, shipped: null, plan: { split: a.plan.split, tests: { ...a.plan.tests } } };
    case "add": {
      const p = PIECE[a.piece], n = count(st.plan, p.id);
      if (!pieces(st.plan.split).includes(p) || (a.by === 1 ? !canAdd(st.plan, p) : n === 0)) return st;
      return { ...st, shipped: null, plan: { ...st.plan, tests: { ...st.plan.tests, [p.id]: n + a.by } } };
    }
    case "split": {
      if (a.on === st.plan.split || (a.on && !canSplit(st.plan))) return st;
      const { renew: _r, decide: _d, job: _j, ...rest } = st.plan.tests;
      return { ...st, shipped: null, plan: { split: a.on, tests: rest } };
    }
    case "ship": {
      if (st.shipped) return st;
      const shipped = ship(st.plan);
      return { ...st, shipped, history: [...st.history, shipped] };
    }
  }
}

const bestOf = (os: Outcome[]) => os.reduce<Outcome | null>((b, o) => (!b || o.lost < b.lost ? o : b), null);
export const best = (st: State) => bestOf(st.history);
export const compared = (st: State) => ({ whole: bestOf(st.history.filter((o) => !o.plan.split && o.tests > 0)), split: bestOf(st.history.filter((o) => o.plan.split && o.tests > 0)) });
export const predictRevealed = (st: State) => { const c = compared(st); return !!c.whole && !!c.split && c.split.lost < c.whole.lost; };

/** One line on what the last release teaches. */
export function hint(o: Outcome): string {
  if (!o.tests) return "No tests, so every bug shipped.";
  const trivial = pieces(o.plan.split).filter((p) => p.quadrant === "trivial" && count(o.plan, p.id));
  const w = PIECE[o.worst];
  if (o.lost < GOAL) return "The decisions are covered case by case, the coordinating code has one test on its ordinary path, and trivial code got little or nothing.";
  if (w.id === "renew") return `Most of the loss is in RenewSubscription. One test of it takes ${minutesPerTest(w)} minutes because five collaborators have to be set up, so you ran out of time before you ran out of paths.`;
  if (w.quadrant === "core") return `Most of the loss is in ${w.name}. It has no collaborators, so each missing path would have cost ${minutesPerTest(w)} minutes.`;
  if (trivial.length > 1) return "Some of your time went into trivial code, where a bug costs almost nothing.";
  return `Most of the loss is in ${w.name}. One test of its ordinary path would show that it is connected.`;
}
