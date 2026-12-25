// After this, the reader can answer: why is the shipping total too high after a join, why does
// DISTINCT not repair it, and where does a fee belong? (One fee per order was written on every line.
// Say what one row is, then keep or split the fee so that it adds up at that grain.)
//
// Four orders and their lines. All money is in cents and every table below is computed from them.

export interface Line { product: Product; cents: number }
export interface Order { id: string; fee: number; lines: Line[] }
export type Product = "lamp" | "bulb" | "desk" | "chair";
export type Design = "wide" | "distinct" | "own" | "share";
export type Question = "total" | "product";

export const PRICE: Record<Product, number> = { lamp: 4000, bulb: 1000, desk: 12000, chair: 6000 };
const l = (product: Product): Line => ({ product, cents: PRICE[product] });
export const START: Order[] = [
  { id: "O1", fee: 500, lines: [l("lamp"), l("bulb")] },
  { id: "O2", fee: 500, lines: [l("desk")] },
  { id: "O3", fee: 800, lines: [l("chair"), l("desk"), l("lamp")] },
  { id: "O4", fee: 400, lines: [l("lamp"), l("bulb")] },
];
export const MAX_LINES = 5;

export const DESIGNS: Record<Design, { label: string; grain: string; sql: string }> = {
  wide: { label: "Join and add up", grain: "an order line, with the fee of the whole order on it", sql: "SELECT SUM(fee) FROM orders JOIN lines USING (order_id)" },
  distinct: { label: "Add DISTINCT", grain: "an order line, with the fee of the whole order on it", sql: "SELECT SUM(DISTINCT fee) FROM orders JOIN lines USING (order_id)" },
  own: { label: "A table of its own", grain: "an order", sql: "SELECT SUM(fee) FROM order_facts" },
  share: { label: "Split over the lines", grain: "an order line, with its share of the fee", sql: "SELECT SUM(fee_share) FROM line_facts" },
};
export const DESIGN_IDS: Design[] = ["wide", "distinct", "own", "share"];

export interface FactRow { order: string; product: Product | null; fee: number; repeat: boolean; counted: boolean }

/** Split a fee over the lines by their price, so that the parts add up to the fee exactly. */
export function split(fee: number, lines: Line[]): number[] {
  const all = lines.reduce((n, x) => n + x.cents, 0);
  let before = 0, given = 0;
  return lines.map((x) => {
    before += x.cents;
    const upTo = Math.round((fee * before) / all), part = upTo - given;
    given = upTo;
    return part;
  });
}

export function facts(orders: Order[], d: Design): FactRow[] {
  if (d === "own") return orders.map((o) => ({ order: o.id, product: null, fee: o.fee, repeat: false, counted: true }));
  if (d === "share") return orders.flatMap((o) => split(o.fee, o.lines).map((fee, i) => ({ order: o.id, product: o.lines[i].product, fee, repeat: false, counted: true })));
  const seen = new Set<number>();
  return orders.flatMap((o) => o.lines.map((x, i) => {
    const counted = d === "wide" || !seen.has(o.fee);
    seen.add(o.fee);
    return { order: o.id, product: x.product, fee: o.fee, repeat: i > 0, counted };
  }));
}
export const realFee = (orders: Order[]) => orders.reduce((n, o) => n + o.fee, 0);
export const total = (rows: FactRow[]) => rows.reduce((n, r) => n + (r.counted ? r.fee : 0), 0);

/** Fee per product, or null when the table does not know the product. */
export function byProduct(orders: Order[], d: Design): { product: Product; cents: number }[] | null {
  if (d === "own") return null;
  const rows = facts(orders, d === "distinct" ? "wide" : d), out = new Map<Product, number[]>();
  for (const r of rows) out.set(r.product!, [...(out.get(r.product!) ?? []), r.fee]);
  return [...out].map(([product, fees]) => ({ product, cents: (d === "distinct" ? [...new Set(fees)] : fees).reduce((a, b) => a + b, 0) })).sort((a, b) => a.product.localeCompare(b.product));
}
export function answer(s: State): { cents: number | null; right: boolean } {
  const real = realFee(s.orders);
  if (s.question === "total") { const cents = total(facts(s.orders, s.design!)); return { cents, right: cents === real }; }
  const parts = byProduct(s.orders, s.design!);
  if (!parts) return { cents: null, right: false };
  const cents = parts.reduce((n, p) => n + p.cents, 0);
  return { cents, right: cents === real };
}

export interface State { orders: Order[]; design: Design | null; question: Question; guess: string | null; tried: Design[]; added: number }
export type Action =
  | { type: "guess"; value: string } | { type: "design"; value: Design } | { type: "question"; value: Question }
  | { type: "add"; order: string } | { type: "reset" };
export const init = (): State => ({ orders: START, design: null, question: "total", guess: null, tried: [], added: 0 });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.tried.length ? s : { ...s, guess: a.value };
    case "design": return { ...s, design: a.value, tried: s.tried.includes(a.value) ? s.tried : [...s.tried, a.value] };
    case "question": return { ...s, question: a.value };
    case "add": {
      const o = s.orders.find((x) => x.id === a.order);
      if (!o || o.lines.length >= MAX_LINES) return s;
      return { ...s, added: s.added + 1, orders: s.orders.map((x) => (x === o ? { ...x, lines: [...x.lines, l("bulb")] } : x)) };
    }
    case "reset": return init();
  }
}
export const euro = (cents: number) => `€${(cents / 100).toFixed(2)}`;
