// Join fan-out: one revenue report, four ways to write its query, over orders the reader edits.
//
// After this, the reader can answer: why did revenue jump when someone joined a second table, and
// how do I write the query so it cannot? (Each payment is repeated once per item of its order, and
// SUM adds every copy. Group each table to one row per order first, then join.)
//
// The rules are SQL's: an inner join produces one row for every matching pair; a left join also
// keeps an order with no match, once, with NULLs; SUM skips NULLs; SUM(DISTINCT x) adds each
// different value once. Both queries report one total over all orders.

export type Query = "payments" | "join" | "distinct" | "aggregate";
export type Join = "left" | "inner";
export type Guess = "less" | "same" | "more";

/** Whole dollars and whole units, to keep the numbers readable. */
export interface Order { id: number; payments: number[]; items: number[] }
export interface State {
  orders: Order[];
  query: Query;
  join: Join;
  guess: Guess | null;
  /** What the first run of the plain join reported. Fixed, so the answer never changes. */
  first: { truth: number; got: number } | null;
}

/** One cell of the drawing: a joined row. `counted` says whether SUM(amount) adds it. */
export interface Row { order: number; payment: number; item: number | null; amount: number; units: number; copy: boolean; counted: boolean }
export interface Report { rows: Row[]; revenue: number; units: number; dropped: number[] }

export const MAX_PAYMENTS = 3;
export const MAX_ITEMS = 4;

const START: Order[] = [
  { id: 501, payments: [100], items: [1] },
  { id: 502, payments: [60, 60], items: [2, 1, 1] },
  { id: 503, payments: [80], items: [] },
];
export const init = (): State => ({ orders: START, query: "payments", join: "left", guess: null, first: null });

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const truth = (orders: Order[]) => ({
  revenue: sum(orders.flatMap((o) => o.payments)),
  units: sum(orders.flatMap((o) => o.items)),
  payments: orders.flatMap((o) => o.payments).length,
});

export function report(orders: Order[], query: Query, join: Join): Report {
  const rows: Row[] = [];
  if (query === "payments") {
    for (const o of orders) o.payments.forEach((amount, p) =>
      rows.push({ order: o.id, payment: p, item: null, amount, units: 0, copy: false, counted: true }));
    return { rows, revenue: sum(rows.map((r) => r.amount)), units: 0, dropped: [] };
  }
  const kept = orders.filter((o) => join === "left" || o.items.length > 0);
  const dropped = orders.filter((o) => !kept.includes(o)).map((o) => o.id);
  if (query === "aggregate") {
    for (const o of kept) rows.push({ order: o.id, payment: 0, item: null, amount: sum(o.payments), units: sum(o.items), copy: false, counted: true });
    return { rows, revenue: sum(rows.map((r) => r.amount)), units: sum(rows.map((r) => r.units)), dropped };
  }
  const seen = new Set<number>();
  for (const o of kept) {
    o.payments.forEach((amount, p) => {
      const items = o.items.length ? o.items : [0];
      items.forEach((units, i) => {
        const counted = query === "join" || !seen.has(amount);
        seen.add(amount);
        rows.push({ order: o.id, payment: p, item: o.items.length ? i : null, amount, units, copy: i > 0, counted });
      });
    });
  }
  // SUM(qty) has the same problem the other way round: each item repeats once per payment.
  return { rows, revenue: sum(rows.filter((r) => r.counted).map((r) => r.amount)), units: sum(rows.map((r) => r.units)), dropped };
}

export const answer = (first: { truth: number; got: number }): Guess =>
  first.got > first.truth ? "more" : first.got < first.truth ? "less" : "same";

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "query"; query: Query }
  | { type: "join"; join: Join }
  | { type: "payments"; id: number; by: 1 | -1 }
  | { type: "items"; id: number; by: 1 | -1 }
  | { type: "reset" };

const resize = (xs: number[], by: 1 | -1, min: number, max: number, next: number) =>
  by === 1 ? (xs.length < max ? [...xs, next] : xs) : xs.length > min ? xs.slice(0, -1) : xs;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.first ? s : { ...s, guess: a.guess };
    case "query": {
      const first = s.first ?? (a.query === "join"
        ? { truth: truth(s.orders).revenue, got: report(s.orders, "join", s.join).revenue } : null);
      return { ...s, query: a.query, first };
    }
    case "join": return { ...s, join: a.join };
    case "payments":
      return { ...s, orders: s.orders.map((o) => o.id === a.id ? { ...o, payments: resize(o.payments, a.by, 1, MAX_PAYMENTS, o.payments[0]) } : o) };
    case "items":
      return { ...s, orders: s.orders.map((o) => o.id === a.id ? { ...o, items: resize(o.items, a.by, 0, MAX_ITEMS, 1) } : o) };
    case "reset": return init();
  }
}

/** One line on why the selected query reports what it does, from the reader's data. */
export function why(s: State): string {
  const t = truth(s.orders);
  const r = report(s.orders, s.query, s.join);
  const lost = r.dropped.length ? ` The inner join also dropped order ${r.dropped.join(" and ")}, which has no items.` : "";
  if (s.query === "payments") return "One row per payment, and nothing repeats. The total is right, but it says nothing about units.";
  if (s.query === "aggregate")
    return `Each table was grouped to one row per order before the join, so nothing repeats.${lost || " Both totals are right."}`;
  if (s.query === "distinct") {
    const missing = s.orders.filter((o) => !r.dropped.includes(o.id)).flatMap((o) => o.payments).length - r.rows.filter((x) => x.counted).length;
    return (missing > 0
      ? `DISTINCT removes equal amounts, not repeated rows. ${missing} real payment${missing === 1 ? " has" : "s have"} the same amount as another and ${missing === 1 ? "was" : "were"} thrown away.`
      : "Right by luck: no two payments have the same amount. The first two equal payments will break it.") + lost;
  }
  const copies = r.rows.filter((x) => x.copy).length;
  if (!copies && r.units > t.units) return `No payment repeats, so revenue is right. The units are not: an item is counted once per payment of its order.${lost}`;
  if (!copies) return `No order here has more than one item, so no payment repeats. This is the data the query was tested on.${lost}`;
  return `${copies} of the ${r.rows.length} joined rows repeat a payment that is already in the sum, once for each extra item in the order. ${t.revenue === r.revenue ? "The errors cancel out here." : ""}${lost}`.replace("  ", " ").trim();
}

/** The closing sentence, once the plain join has been run. */
export function summary(s: State): string | null {
  if (!s.first) return null;
  const t = truth(s.orders);
  const j = report(s.orders, "join", "left");
  const g = report(s.orders, "aggregate", "left");
  const off = j.revenue - t.revenue;
  return `Your customers made ${t.payments} payments worth $${t.revenue} and bought ${t.units} units. Joining first turned them into ${j.rows.length} rows and reported $${j.revenue}${off ? `, $${off} too much` : ", which is right only because no payment repeats"}, and ${j.units} units. Grouping first reported $${g.revenue} and ${g.units} units.`;
}
