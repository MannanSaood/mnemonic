// After this, the reader can answer: how can saving a phone number delete a VAT number, and what
// must a request say so that it cannot?
export type Field = "name" | "phone" | "note" | "vat_id";
export type App = "old" | "new";
export type Wish = "keep" | "set" | "clear";
export type Style = "put" | "loose" | "merge" | "mask";
export type Row = Record<Field, string | null>;

export const FIELDS: Field[] = ["name", "phone", "note", "vat_id"];
export const KNOWS: Record<App, Field[]> = { old: ["name", "phone"], new: ["name", "phone", "note", "vat_id"] };
export const START: Row = { name: "Ana Silva", phone: "+351 210 555 010", note: "Ring twice", vat_id: "PT501" };
export const NEW_PHONE = "+351 910 000 111";
export const STYLES: { id: Style; name: string }[] = [
  { id: "put", name: "Full replace" }, { id: "loose", name: "Loose patch" }, { id: "merge", name: "Merge patch" }, { id: "mask", name: "Field mask" },
];

export interface State { app: App; wish: Wish; style: Style; sent: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "app"; value: App }
  | { type: "wish"; value: Wish }
  | { type: "style"; value: Style }
  | { type: "send" }
  | { type: "reset" };
export const init = (): State => ({ app: "old", wish: "set", style: "put", sent: false, prediction: null });

export interface Req { line: string; body: Partial<Row>; mask?: Field[] }
/** What the app writes on the wire. It can only mention fields it knows. */
export function request(app: App, wish: Wish, style: Style): Req {
  const phone = wish === "set" ? NEW_PHONE : wish === "clear" ? null : START.phone;
  if (style === "put") {
    const body: Partial<Row> = {};
    for (const f of KNOWS[app]) body[f] = f === "phone" ? phone : START[f];
    return { line: "PUT /v1/customers/cus_1", body };
  }
  if (style === "mask") return { line: `PATCH /v1/customers/cus_1?update_mask=${wish === "keep" ? "" : "phone"}`, body: wish === "set" ? { phone } : {}, mask: wish === "keep" ? [] : ["phone"] };
  return { line: "PATCH /v1/customers/cus_1", body: wish === "keep" ? {} : { phone } };
}
/** What the server makes of it. */
export function apply(row: Row, r: Req, style: Style): Row {
  const out = { ...row };
  for (const f of FIELDS) {
    const there = f in r.body, v = r.body[f] ?? null;
    if (style === "put") out[f] = v;
    else if (style === "loose") { if (v !== null) out[f] = v; }
    else if (style === "merge") { if (there) out[f] = v; }
    else if (r.mask!.includes(f)) out[f] = v;
  }
  return out;
}
export type Fate = "same" | "done" | "wiped" | "ignored";
export function outcome(app: App, wish: Wish, style: Style) {
  const req = request(app, wish, style), row = apply(START, req, style);
  const want: Row = { ...START, phone: wish === "set" ? NEW_PHONE : wish === "clear" ? null : START.phone };
  const fate = Object.fromEntries(FIELDS.map((f) => [f, row[f] === want[f] ? (want[f] === START[f] ? "same" : "done") : row[f] === START[f] ? "ignored" : "wiped"])) as Record<Field, Fate>;
  const of = (k: Fate) => FIELDS.filter((f) => fate[f] === k);
  return { req, row, fate, wiped: of("wiped"), ignored: of("ignored"), ok: of("wiped").length + of("ignored").length === 0 };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "app": return { ...s, app: a.value };
    case "wish": return { ...s, wish: a.value };
    case "style": return { ...s, style: a.value };
    case "send": return { ...s, sent: true };
    case "reset": return init();
  }
}
