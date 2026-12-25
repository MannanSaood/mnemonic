// Slide the frame: one small orders table, and the rows each SUM really adds up.
//
// After this, the reader can answer: how does a row see its neighbours without being folded away,
// and why does a running total jump early when two orders share a day? (The default frame runs to the
// last row with the same ORDER BY value. ROWS stops at the row itself.)
//
// The rules are SQL's: PARTITION BY splits rows, ORDER BY sorts them inside a partition, and the frame
// picks rows from there. With ORDER BY and no frame clause, the frame is RANGE UNBOUNDED PRECEDING.

export type Mode = "group" | "default" | "rows" | "last3" | "latest";
export type Guess = "70" | "95" | "65";
export interface Order { id: number; customer: number; day: number; total: number }

export interface State {
  orders: Order[];
  mode: Mode;
  /** ORDER BY day, or ORDER BY day, id. */
  unique: boolean;
  partition: boolean;
  selected: number;
  guess: Guess | null;
  /** Set once the default frame has run over the two orders of 3 May. */
  seen: boolean;
}

const START: Order[] = [
  { id: 1, customer: 7, day: 1, total: 30 },
  { id: 2, customer: 7, day: 3, total: 40 },
  { id: 3, customer: 7, day: 3, total: 25 },
  { id: 4, customer: 7, day: 6, total: 10 },
  { id: 5, customer: 8, day: 2, total: 60 },
  { id: 6, customer: 8, day: 5, total: 20 },
];
export const init = (): State => ({ orders: START, mode: "group", unique: false, partition: true, selected: 2, guess: null, seen: false });

const sum = (os: Order[]) => os.reduce((a, o) => a + o.total, 0);

/** The rows in the order the window reads them. Rows with the same key keep their stored order here. */
export function sorted(s: State): Order[] {
  const split = s.partition || s.mode === "group" || s.mode === "latest";
  return [...s.orders].sort((a, b) => (split ? a.customer - b.customer : 0) || a.day - b.day || a.id - b.id);
}

export function partitionOf(s: State, id: number): Order[] {
  const me = s.orders.find((o) => o.id === id)!;
  return sorted(s).filter((o) => !(s.partition || s.mode === "group" || s.mode === "latest") || o.customer === me.customer);
}

/** Rows that share the ORDER BY value with this one, itself included. */
export function peers(s: State, id: number): Order[] {
  const me = s.orders.find((o) => o.id === id)!;
  return partitionOf(s, id).filter((o) => o.day === me.day && (!s.unique || o.id === me.id));
}

/** The rows the function reads for one output row. */
export function frame(s: State, id: number): Order[] {
  const part = partitionOf(s, id);
  const at = part.findIndex((o) => o.id === id);
  if (s.mode === "rows") return part.slice(0, at + 1);
  if (s.mode === "last3") return part.slice(Math.max(0, at - 2), at + 1);
  if (s.mode === "default") {
    const last = peers(s, id).at(-1)!;
    return part.slice(0, part.indexOf(last) + 1);
  }
  return part;
}

export interface OutRow { order: Order; value: number; early: boolean; kept: boolean }

/** Result rows for every mode except group. `early`: the total already holds rows listed below this one. */
export function result(s: State): OutRow[] {
  return sorted(s).map((order) => {
    const part = partitionOf(s, order.id);
    if (s.mode === "latest") {
      const rn = part.length - part.findIndex((o) => o.id === order.id);
      return { order, value: rn, early: false, kept: rn === 1 };
    }
    const f = frame(s, order.id);
    const at = part.findIndex((o) => o.id === order.id);
    return { order, value: sum(f), early: f.some((o) => part.indexOf(o) > at), kept: true };
  });
}

export function groups(s: State): { customer: number; total: number; ids: number[] }[] {
  return [7, 8].map((customer) => {
    const os = s.orders.filter((o) => o.customer === customer);
    return { customer, total: sum(os), ids: os.map((o) => o.id) };
  });
}

export const tied = (s: State) => s.orders.find((o) => o.id === 2)!.day === s.orders.find((o) => o.id === 3)!.day;

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "mode"; mode: Mode }
  | { type: "unique"; unique: boolean }
  | { type: "partition"; partition: boolean }
  | { type: "select"; id: number }
  | { type: "move" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  const n = apply(s, a);
  const hit = n.mode === "default" && !n.unique && n.partition && tied(n);
  return !n.seen && hit ? { ...n, seen: true } : n;
}

function apply(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.seen ? s : { ...s, guess: a.guess };
    case "mode": return { ...s, mode: a.mode };
    case "unique": return { ...s, unique: a.unique };
    case "partition": return { ...s, partition: a.partition };
    case "select": return { ...s, selected: a.id };
    // Order 3 moves between 3 May, a tie with order 2, and 4 May.
    case "move": return { ...s, orders: s.orders.map((o) => (o.id === 3 ? { ...o, day: o.day === 3 ? 4 : 3 } : o)) };
    case "reset": return init();
  }
}

export function sql(s: State): string {
  const by = [s.partition ? "PARTITION BY customer" : "", `ORDER BY day${s.unique ? ", id" : ""}`].filter(Boolean).join(" ");
  switch (s.mode) {
    case "group": return "SELECT customer, SUM(total)\nFROM orders\nGROUP BY customer";
    case "latest": return "ROW_NUMBER() OVER (\n  PARTITION BY customer ORDER BY day DESC, id DESC\n) AS rn\n-- outer query: WHERE rn = 1";
    case "default": return `SUM(total) OVER (\n  ${by}\n)`;
    case "rows": return `SUM(total) OVER (\n  ${by}\n  ROWS UNBOUNDED PRECEDING\n)`;
    case "last3": return `SUM(total) OVER (\n  ${by}\n  ROWS 2 PRECEDING\n)`;
  }
}

export function why(s: State): string {
  if (s.mode === "group") return `${s.orders.length} rows became 2. The totals are there, and the orders behind them are gone.`;
  if (s.mode === "latest") return "Every order keeps its row and gets a number inside its customer, newest first. Keep number 1 and you have the latest order, with all its columns.";
  const f = frame(s, s.selected);
  const total = `Order ${s.selected} adds up ${f.map((o) => `$${o.total}`).join(" + ")} = $${sum(f)}.`;
  const at = f.findIndex((o) => o.id === s.selected);
  if (s.mode === "default") {
    if (at < f.length - 1) return `${total} The default frame ends at the last row with the same day, so it already holds order ${f.slice(at + 1).map((o) => o.id).join(" and ")}, further down.`;
    return `${total} ${peers(s, s.selected).length > 1 ? "It is the last row of its day, so this one looks normal." : "No other row shares its place in the order, so the frame ends here."}`;
  }
  if (!s.unique && peers(s, s.selected).length > 1) return `${total} ROWS stops at this row. Orders 2 and 3 share a day, so the database may put either one first. Add id to ORDER BY to fix the order.`;
  return s.mode === "last3" ? `${total} The frame slides: this row and at most two before it.` : `${total} ROWS stops at this row, whatever its neighbours hold.`;
}

export function summary(s: State): string | null {
  if (!s.seen) return null;
  const run = (mode: Mode) => result({ ...s, mode }).find((r) => r.order.id === 2)!.value;
  const d = run("default"), r = run("rows");
  return d === r
    ? `With your settings both frames give order 2 a running total of $${r}. No other row has its place in the order.`
    : `Order 2 had a running total of $${d} with the default frame and $${r} with ROWS. The $${d - r} between them comes from another order with the same sort value.`;
}
