// One list, three copies: an event has fields, and three programs need the same fields in their form.
//
// After this, the reader can answer: a service, a dashboard and a table describe the same event. How do
// I keep them the same without hoping that everybody remembers all three?
//
// The list of fields is plain text. The reader changes it. By hand, each copy must be edited on its
// own. With the generator, one press writes all three. The real difference between list and copies is
// computed, and so is what breaks when an event is sent.
// Plain state + a pure step function, so it can be tested without a browser.

export type Type = "text" | "int" | "time";
export interface Field { name: string; type: Type }
export const COPIES = ["go", "ts", "sql"] as const;
export type Copy = (typeof COPIES)[number];
export const COPY_NAME: Record<Copy, string> = { go: "event.go", ts: "event.ts", sql: "event.sql" };

export const FIRST: Field[] = [{ name: "order_id", type: "text" }, { name: "amount", type: "int" }, { name: "at", type: "time" }];
export const REQUESTS = [
  { id: "currency", text: "Orders can be in other currencies. Add the field currency.", apply: (f: Field[]): Field[] => [...f, { name: "currency", type: "text" }] },
  { id: "cents", text: "Someone read the amount as euros. Rename it to amount_cents.", apply: (f: Field[]): Field[] => f.map((x) => (x.name === "amount" ? { ...x, name: "amount_cents" } : x)) },
  { id: "region", text: "The dashboard needs the region. Add the field region.", apply: (f: Field[]): Field[] => [...f, { name: "region", type: "text" }] },
  { id: "at", text: "Call the time what it is. Rename at to created_at.", apply: (f: Field[]): Field[] => f.map((x) => (x.name === "at" ? { ...x, name: "created_at" } : x)) },
] as const;
export type Prediction = "zero" | "four" | "twelve";

export interface State {
  list: Field[];
  copies: Record<Copy, Field[]>;
  done: number; // requests applied to the list
  edits: number; // places the reader changed by hand, the list included
  runs: number; // presses of the generator
  shipped: { broken: number }[]; // one entry per release: programs that had the wrong fields
  prediction: Prediction | null;
}
const same = () => ({ go: FIRST, ts: FIRST, sql: FIRST });
export const init = (): State => ({ list: FIRST, copies: same(), done: 0, edits: 0, runs: 0, shipped: [], prediction: null });
export type Action = { type: "predict"; value: Prediction } | { type: "request" } | { type: "copy"; copy: Copy } | { type: "generate" } | { type: "ship" } | { type: "reset" };

/** Fields that differ between the list and a copy, by name and type. */
export function drift(list: Field[], copy: Field[]): { missing: string[]; extra: string[] } {
  const has = (fs: Field[], f: Field) => fs.some((x) => x.name === f.name && x.type === f.type);
  return { missing: list.filter((f) => !has(copy, f)).map((f) => f.name), extra: copy.filter((f) => !has(list, f)).map((f) => f.name) };
}
export const stale = (s: State): Copy[] => COPIES.filter((c) => { const d = drift(s.list, s.copies[c]); return d.missing.length + d.extra.length > 0; });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.done ? s : { ...s, prediction: a.value };
    case "request": return s.done < REQUESTS.length && s.shipped.length === s.done ? { ...s, list: REQUESTS[s.done].apply(s.list), done: s.done + 1, edits: s.edits + 1 } : s;
    case "copy": return stale(s).includes(a.copy) ? { ...s, copies: { ...s.copies, [a.copy]: s.list }, edits: s.edits + 1 } : s;
    case "generate": return { ...s, copies: { go: s.list, ts: s.list, sql: s.list }, runs: s.runs + 1 };
    case "ship": return s.shipped.length < s.done ? { ...s, shipped: [...s.shipped, { broken: stale(s).length }] } : s;
    case "reset": return init();
  }
}

export const title = (n: string) => n.split("_").map((w) => (w === "id" ? "ID" : w[0].toUpperCase() + w.slice(1))).join("");
const GO: Record<Type, string> = { text: "string", int: "int64", time: "time.Time" }, TS: Record<Type, string> = { text: "string", int: "number", time: "string" }, SQL: Record<Type, string> = { text: "text", int: "bigint", time: "timestamptz" };
/** What the generator writes for a list of fields. */
export function render(copy: Copy, fields: Field[]): string[] {
  if (copy === "go") return ["type Order struct {", ...fields.map((f) => `  ${title(f.name)} ${GO[f.type]}`), "}"];
  if (copy === "ts") return ["interface Order {", ...fields.map((f) => `  ${f.name}: ${TS[f.type]};`), "}"];
  return ["create table orders (", ...fields.map((f, i) => `  ${f.name} ${SQL[f.type]}${i < fields.length - 1 ? "," : ""}`), ");"];
}
export const asText = (fields: Field[]) => fields.map((f) => `${f.name} ${f.type}`);

export function summary(s: State): string {
  if (!s.shipped.length) return "";
  const n = s.shipped.length, broken = s.shipped.reduce((x, y) => x + y.broken, 0), bad = s.shipped.filter((x) => x.broken).length;
  const head = `You released ${n} ${n === 1 ? "change" : "changes"} with ${s.edits} edits by hand and ${s.runs} ${s.runs === 1 ? "run" : "runs"} of the generator. `;
  return broken
    ? `${head}In ${bad} of ${n} ${n === 1 ? "release" : "releases"} a program had other fields than the list, ${broken} ${broken === 1 ? "program" : "programs"} in all. A check that generates again and compares would have stopped ${bad === 1 ? "it" : "them"}.`
    : s.edits > s.done
      ? `${head}Everything matched, because you remembered each copy. The generator needs ${n === 1 ? "one edit" : `${n} edits`} for the same result.`
      : `${head}You wrote each change once, in the list, and all three programs had it.`;
}
