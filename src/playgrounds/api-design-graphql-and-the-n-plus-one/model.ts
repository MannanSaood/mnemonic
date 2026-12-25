// After this, the reader can answer: why can one more field in a client's query cost twenty SQL
// queries, what does batching repair, and what does it leave open?
export const FIRST = [5, 20, 50];
export const LIMITS = [0, 100, 1000, 10000];
/** Items in each order of this shop. */
export const ITEMS = 3;

export interface State { first: number; courier: boolean; items: boolean; deep: number; batch: boolean; limit: number; seen: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "first"; value: number }
  | { type: "toggle"; field: "courier" | "items" | "batch" }
  | { type: "deep"; value: number }
  | { type: "limit"; value: number }
  | { type: "reset" };
export const init = (): State => ({ first: 20, courier: false, items: false, deep: 0, batch: false, limit: 0, seen: false, prediction: null });

export function queryText(s: State): string {
  const out = ["{ customer(id: \"c_7\") {", "    name"];
  const level = (d: number, pad: string) => {
    out.push(`${pad}orders(first: ${s.first}) {`, `${pad}  total`);
    if (s.courier) out.push(`${pad}  courier { name }`);
    if (s.items) out.push(`${pad}  items(first: ${ITEMS}) { product { name } }`);
    if (d < s.deep) { out.push(`${pad}  customer {`); level(d + 1, `${pad}    `); out.push(`${pad}  }`); }
    out.push(`${pad}}`);
  };
  level(0, "    ");
  out.push("} }");
  return out.join("\n");
}

export interface Line { what: string; naive: number; batched: number }
export interface Result { lines: Line[]; queries: number; naive: number; batched: number; orders: number; cost: number; refused: boolean }
export function result(s: State): Result {
  const lines: Line[] = [{ what: "the customer", naive: 1, batched: 1 }];
  let orders = 0, lists = 1, cost = 1;
  for (let d = 0; d <= s.deep; d++) {
    const n = lists * s.first; // orders on this level
    const at = d ? `, level ${d + 1}` : "";
    lines.push({ what: `orders${at}`, naive: lists, batched: 1 });
    if (s.courier) { lines.push({ what: `couriers${at}`, naive: n, batched: 1 }); cost += n; }
    if (s.items) { lines.push({ what: `items${at}`, naive: n, batched: 1 }, { what: `products${at}`, naive: n * ITEMS, batched: 1 }); cost += n * ITEMS * 2; }
    if (d < s.deep) { lines.push({ what: `customer of each order${at}`, naive: n, batched: 1 }); cost += n; }
    orders += n; cost += n; lists = n;
  }
  const naive = lines.reduce((a, l) => a + l.naive, 0), batched = lines.reduce((a, l) => a + l.batched, 0);
  const refused = s.limit > 0 && cost > s.limit;
  return { lines, naive, batched, queries: refused ? 0 : s.batch ? batched : naive, orders, cost, refused };
}
export function step(s: State, a: Action): State {
  const mark = (n: State): State => ({ ...n, seen: n.seen || (n.courier && !n.batch && n.first === 20) });
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "first": return FIRST.includes(a.value) ? mark({ ...s, first: a.value }) : s;
    case "toggle": return mark({ ...s, [a.field]: !s[a.field] });
    case "deep": return { ...s, deep: Math.max(0, Math.min(2, a.value)) };
    case "limit": return { ...s, limit: a.value };
    case "reset": return init();
  }
}
