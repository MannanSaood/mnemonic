// Three reports, one planner: repair its row estimates until every plan is right.
//
// After this, the reader can answer: why does the planner pick a plan that is ten times too
// expensive, and which repair fits which cause? (It compares costs computed from estimated rows.
// Statistics from before an import do not know the new day, so ANALYZE fixes that. Per-column
// statistics cannot see that two columns move together, so ANALYZE alone does not fix that; it
// needs CREATE STATISTICS first. Forbidding a plan type repairs nothing and hurts other queries.)
//
// 10,000,000 payments are joined to 1,000,000 customers, stored on 25,000 pages.
//   nested loop: for every payment found, 3 index pages and 1 table page of customers
//   hash join:   every page of customers, once
// The planner takes the cheaper one for the rows it expects. Cost is page visits here. PostgreSQL's
// cost model has more terms, and its switch point is elsewhere. Finding the payments costs the
// same in both plans and is left out.
// Estimates follow PostgreSQL: selectivities of several conditions are multiplied; a value that is
// not in a complete list of common values gets about 1 row; a functional dependency of degree 1
// makes the second condition add nothing.

export const PAYMENTS = 10_000_000, CUSTOMER_PAGES = 25_000, LOOKUP = 4;
/** Rows at which both plans cost the same. */
export const CROSSOVER = CUSTOMER_PAGES / LOOKUP;
export type QueryId = "customer" | "import" | "japan";
export const QUERY_IDS: QueryId[] = ["customer", "import", "japan"];
export const QUERIES: Record<QueryId, { title: string; where: string; actual: number }> = {
  customer: { title: "One customer", where: "customer_id = 7", actual: 50 },
  import: { title: "Tonight's import", where: "settled_on = today", actual: 100_000 },
  japan: { title: "Yen in Japan", where: "country = 'JP' AND currency = 'JPY'", actual: 100_000 },
};
export type Plan = "loop" | "hash";
export type Guess = "same" | "ten" | "hundred";

export interface Result { plan: Plan; estimate: number; reads: number }
export interface State {
  /** ANALYZE ran after the import. */
  analyzed: boolean;
  /** CREATE STATISTICS ran. It holds no data until the next ANALYZE. */
  object: boolean;
  objectFilled: boolean;
  loopAllowed: boolean;
  last: Record<QueryId, Result> | null;
  history: { total: number; loopAllowed: boolean }[];
  guess: Guess | null;
  revealed: boolean;
}

export function estimate(s: Pick<State, "analyzed" | "objectFilled">, q: QueryId): number {
  if (q === "customer") return 50;
  if (q === "import") return s.analyzed ? 100_000 : 1;
  // 1% of payments are from Japan and 1% are in yen
  return s.objectFilled ? PAYMENTS / 100 : PAYMENTS / 100 / 100;
}
export const why = (s: State, q: QueryId): string => {
  if (q === "customer") return "10,000,000 payments / 200,000 paying customers = 50";
  if (q === "import") return s.analyzed ? "today is on the list of common days: 1% of 10,000,000" : "today is not on the list of known days, and those add up to 100%: about 1";
  if (s.objectFilled) return "1% from Japan. Knowing the country gives the currency, so yen adds nothing";
  return "10,000,000 x 1% from Japan x 1% in yen";
};
export const cost = (plan: Plan, rows: number) => (plan === "loop" ? rows * LOOKUP : CUSTOMER_PAGES);
export const choose = (rows: number, loopAllowed: boolean): Plan => (loopAllowed && cost("loop", rows) < cost("hash", rows) ? "loop" : "hash");

export function execute(s: State, q: QueryId): Result {
  const est = estimate(s, q), plan = choose(est, s.loopAllowed);
  return { plan, estimate: est, reads: cost(plan, QUERIES[q].actual) };
}
/** Page visits if the planner had known the true number of rows. */
export const best = (q: QueryId) => cost(choose(QUERIES[q].actual, true), QUERIES[q].actual);
export const totalReads = (r: Record<QueryId, Result>) => QUERY_IDS.reduce((n, q) => n + r[q].reads, 0);
export const BEST_TOTAL = QUERY_IDS.reduce((n, q) => n + best(q), 0);

export const init = (): State => ({
  analyzed: false, object: false, objectFilled: false, loopAllowed: true, last: null, history: [], guess: null, revealed: false,
});

export type Action =
  | { type: "guess"; guess: Guess } | { type: "run" } | { type: "analyze" } | { type: "create" }
  | { type: "loop"; allowed: boolean } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "run": {
      const last = Object.fromEntries(QUERY_IDS.map((q) => [q, execute(s, q)])) as Record<QueryId, Result>;
      return { ...s, last, revealed: true, history: [...s.history, { total: totalReads(last), loopAllowed: s.loopAllowed }] };
    }
    // a repair changes the estimates at once; the old measurements no longer apply
    case "analyze": return { ...s, analyzed: true, objectFilled: s.object, last: null };
    case "create": return s.object ? s : { ...s, object: true, last: null };
    case "loop": return a.allowed === s.loopAllowed ? s : { ...s, loopAllowed: a.allowed, last: null };
    case "reset": return init();
  }
}

const n = (x: number) => x.toLocaleString("en-US");
export function summary(s: State): string | null {
  if (!s.last) return null;
  const first = s.history[0].total, now = totalReads(s.last);
  const bad = QUERY_IDS.filter((q) => s.last![q].reads > best(q));
  const start = s.history.length === 1 ? `Your three reports visited ${n(now)} pages of customers.` : `Your first run visited ${n(first)} pages of customers, and this one ${n(now)}.`;
  if (!bad.length) return `${start} Every plan is now the best one, and you changed no query.`;
  if (!s.loopAllowed) return `${start} Without nested loops, the report for one customer reads all ${n(CUSTOMER_PAGES)} pages instead of ${n(best("customer"))}.`;
  return `${start} The best plans need ${n(BEST_TOTAL)}. Still wrong: ${bad.map((q) => `${QUERIES[q].title}, estimate ${n(s.last![q].estimate)}, really ${n(QUERIES[q].actual)}`).join("; ")}.`;
}
