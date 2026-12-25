// After this, the reader can answer: which clients have to change when I change a table,
// and what do I have to decide on the first day so that the answer is "none"?
export type Part = "id" | "address" | "items" | "cancel";
export type Shape = "table" | "client";
export const PARTS: { id: Part; name: string; table: string; client: string; change: string; hurts: string }[] = [
  { id: "address", name: "Delivery address", table: "GET /order_addresses?order_id=48213", client: "ship_to inside the order", change: "Addresses move to a shared table", hurts: "/order_addresses is empty and the labels print blank" },
  { id: "items", name: "What was bought", table: "GET /order_products, then each product", client: "items inside the order", change: "order_products becomes order_lines", hurts: "/order_products is gone and the page has no items" },
  { id: "id", name: "Name of an order", table: "48213, the row number", client: "ord_7Hq2, a public id", change: "Two shops merge into one database", hurts: "row numbers changed, and saved links open other orders" },
  { id: "cancel", name: "Cancelling", table: "PATCH status = 4", client: "POST /orders/{id}/cancel", change: "A cancelled order must also be refunded", hurts: "clients set the number, and nobody gets the money back" },
];
export const CLIENTS = [
  { name: "Web shop", wait: "fixed today" },
  { name: "Phone app", wait: "old versions stay for years" },
  { name: "Partner", wait: "frozen until January" },
];
export const PRODUCTS = 4;
export const ROUND_TRIP = 120; // ms on a mobile link

export interface State { shape: Record<Part, Shape>; ran: Part[]; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "shape"; part: Part; value: Shape }
  | { type: "run"; part: Part }
  | { type: "year" }
  | { type: "all"; value: Shape }
  | { type: "reset" };

const every = (v: Shape): Record<Part, Shape> => ({ id: v, address: v, items: v, cancel: v });
export const init = (): State => ({ shape: every("table"), ran: [], prediction: null });

/** The calls that draw one order page, in order. A later call needs the reply of an earlier one. */
export function pageCalls(s: State): string[] {
  const name = s.shape.id === "table" ? "48213" : "ord_7Hq2";
  const calls = [`GET /orders/${name}`];
  if (s.shape.address === "table") calls.push(`GET /order_addresses?order_id=${name}`);
  if (s.shape.items === "table") {
    calls.push(`GET /order_products?order_id=${name}`);
    for (let i = 1; i <= PRODUCTS; i++) calls.push(`GET /products/${510 + i}`);
  }
  return calls;
}
export const broken = (s: State): Part[] => s.ran.filter((p) => s.shape[p] === "table");
export const result = (s: State) => {
  const b = broken(s), calls = pageCalls(s);
  return { broken: b, quiet: s.ran.length - b.length, fixes: b.length * CLIENTS.length, calls, ms: calls.length * ROUND_TRIP, revealed: s.ran.includes("address") };
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "shape": return { ...s, shape: { ...s.shape, [a.part]: a.value } };
    case "run": return { ...s, ran: s.ran.includes(a.part) ? s.ran.filter((p) => p !== a.part) : [...s.ran, a.part] };
    case "year": return { ...s, ran: PARTS.map((p) => p.id) };
    case "all": return { ...s, shape: every(a.value) };
    case "reset": return init();
  }
}
