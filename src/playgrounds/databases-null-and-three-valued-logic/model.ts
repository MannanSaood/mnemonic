// Truth lab: which customers does "never ordered" find once an order has no customer?
//
// After this, the reader can answer: why did my NOT IN query suddenly return nothing, and what do I
// write in its place? (The NULL makes every "is not this one" test unknown, WHERE keeps only true,
// and NOT EXISTS asks a question whose answer is never unknown.)
//
// The rules are SQL's: a comparison with NULL is unknown; x IN (list) is an OR of equalities; NOT IN
// is its negation; EXISTS is true or false and never unknown; WHERE keeps a row only on true.

export type Truth = "true" | "false" | "unknown";
export type Query = "notin" | "filtered" | "notexists" | "in";
export type Guess = "both" | "one" | "none";

export const eq = (a: number | null, b: number | null): Truth =>
  a === null || b === null ? "unknown" : a === b ? "true" : "false";
export const not = (t: Truth): Truth => (t === "true" ? "false" : t === "false" ? "true" : "unknown");
/** One true decides an OR. Otherwise one unknown leaves it open. An empty OR is false. */
export const or = (ts: Truth[]): Truth =>
  ts.includes("true") ? "true" : ts.includes("unknown") ? "unknown" : "false";
export const and = (ts: Truth[]): Truth => not(or(ts.map(not)));

export const CUSTOMERS = [101, 102, 103, 104];
export const MAX_ORDERS = 5;

/** `who` really placed the order. A guest order does not record it, so its customer_id is NULL. */
export interface Order { id: number; who: number; guest: boolean }
export interface State {
  orders: Order[];
  query: Query;
  nextId: number;
  guess: Guess | null;
  /** Set once NOT IN has been run over a list with a NULL in it. */
  seen: boolean;
}

export const init = (): State => ({
  orders: [{ id: 1, who: 101, guest: false }, { id: 2, who: 103, guest: false }],
  query: "notin", nextId: 3, guess: null, seen: false,
});

export const customerId = (o: Order): number | null => (o.guest ? null : o.who);

/** One test of one customer against one order, as the chosen query makes it. null: order not in the list. */
export function cell(query: Query, customer: number, o: Order): Truth | null {
  const id = customerId(o);
  if (query === "filtered" && id === null) return null;
  const same = eq(customer, id);
  return query === "notin" || query === "filtered" ? not(same) : same;
}

export interface Verdict { customer: number; cells: (Truth | null)[]; result: Truth; kept: boolean }

export function verdicts(orders: Order[], query: Query): Verdict[] {
  return CUSTOMERS.map((customer) => {
    const cells = orders.map((o) => cell(query, customer, o));
    const tests = cells.filter((c): c is Truth => c !== null);
    const result: Truth =
      query === "in" ? or(tests)
      : query === "notexists" ? (tests.includes("true") ? "false" : "true")
      : and(tests);
    return { customer, cells, result, kept: result === "true" };
  });
}

export const kept = (orders: Order[], query: Query) => verdicts(orders, query).filter((v) => v.kept).map((v) => v.customer);

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "query"; query: Query }
  | { type: "guest" }
  | { type: "order"; who: number }
  | { type: "identify"; id: number }
  | { type: "remove"; id: number }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const next = apply(s, a);
  const hit = next.query === "notin" && next.orders.some((o) => o.guest);
  return a.type !== "reset" && !next.seen && hit ? { ...next, seen: true } : next;
}

function apply(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.seen ? s : { ...s, guess: a.guess };
    case "query": return { ...s, query: a.query };
    case "guest":
    case "order": {
      if (s.orders.length >= MAX_ORDERS) return s;
      const o: Order = { id: s.nextId, who: a.type === "order" ? a.who : 104, guest: a.type === "guest" };
      return { ...s, orders: [...s.orders, o], nextId: s.nextId + 1 };
    }
    // Click an order: hide or fill in its customer.
    case "identify": return { ...s, orders: s.orders.map((o) => (o.id === a.id ? { ...o, guest: !o.guest } : o)) };
    case "remove": return { ...s, orders: s.orders.filter((o) => o.id !== a.id) };
    case "reset": return init();
  }
}

const names = (ids: number[]) => (ids.length ? ids.join(" and ").replace(/ and (?=.* and )/g, ", ") : "nobody");

/** One line on why the table looks as it does. */
export function why(s: State): string {
  const vs = verdicts(s.orders, s.query);
  const guests = s.orders.filter((o) => o.guest).length;
  if (s.query === "notexists")
    return "Each customer asks: is there an order row with my id? A NULL never matches, so it is not a row for anyone. The answer is always yes or no.";
  if (s.query === "filtered")
    return guests ? "The NULL is removed before the list is built, so every test is true or false again." : "No order has a NULL, so the filter changes nothing yet.";
  if (s.query === "in")
    return guests
      ? "IN needs one true, and customers with an order still have it. The others are unknown now, and WHERE drops them just as it dropped false. That is why IN looks healthy."
      : "IN needs one true test in the row.";
  if (!guests) return s.orders.length ? "NOT IN needs every test in the row to be true. With no NULL, they can be." : "The list is empty, so there is no test to fail. Every customer is kept.";
  const open = vs.filter((v) => v.result === "unknown").length;
  return `NOT IN needs every test in the row to be true. The guest order could belong to any customer, so its test is unknown for all of them. ${open} customer${open === 1 ? " ends" : "s end"} as unknown, and WHERE keeps only true.`;
}

export function summary(s: State): string | null {
  if (!s.seen) return null;
  const guests = s.orders.filter((o) => o.guest).length;
  const right = kept(s.orders, "notexists");
  if (!guests) return `With every order identified, NOT IN and NOT EXISTS agree: ${names(right)}. The difference only shows when a NULL arrives.`;
  return `Of your ${s.orders.length} orders, ${guests} ${guests === 1 ? "has" : "have"} no customer. NOT IN found ${names(kept(s.orders, "notin"))}. NOT EXISTS found ${names(right)}.`;
}
