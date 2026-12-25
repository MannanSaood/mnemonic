// After this, the reader can answer: why is the same change safe in a request and breaking in a
// reply, and what can a tolerant client save me from?
export type Dir = "in" | "out";
export type Client = "strict" | "tolerant";
export type Call = "safe" | "breaks";
export type RowId = "field" | "value" | "always" | "missing" | "shorter" | "longer";
interface Cell { strict: Call; tolerant: Call; says: string; saysTolerant?: string }
export const ROWS: { id: RowId; name: string; example: string; in: Cell; out: Cell }[] = [
  { id: "field", name: "A new optional field", example: "parcels",
    in: { strict: "safe", tolerant: "safe", says: "It does not send the field. The server does what it did before." },
    out: { strict: "breaks", tolerant: "safe", says: "Error: unknown field \"parcels\".", saysTolerant: "It skips the field." } },
  { id: "value", name: "One more allowed value", example: "status: partly_shipped",
    in: { strict: "safe", tolerant: "safe", says: "It never sends the new value." },
    out: { strict: "breaks", tolerant: "safe", says: "Error: unknown status \"partly_shipped\".", saysTolerant: "It shows \"In progress\"." } },
  { id: "always", name: "An optional field becomes required", example: "phone",
    in: { strict: "breaks", tolerant: "breaks", says: "422: phone is missing. It has never sent one." },
    out: { strict: "safe", tolerant: "safe", says: "It could already read the field. Now it is always there." } },
  { id: "missing", name: "A required field may be missing", example: "delivery_date",
    in: { strict: "safe", tolerant: "safe", says: "It still sends the field, and that is still fine." },
    out: { strict: "breaks", tolerant: "breaks", says: "It reads a date that is not there, and stops." } },
  { id: "shorter", name: "The text limit falls to 100", example: "note, 200 before",
    in: { strict: "breaks", tolerant: "breaks", says: "422: note is too long. Yesterday 150 characters were fine." },
    out: { strict: "safe", tolerant: "safe", says: "It has room for 200 and gets less." } },
  { id: "longer", name: "The text limit rises to 200", example: "note, 100 before",
    in: { strict: "safe", tolerant: "safe", says: "It sends short notes, as always." },
    out: { strict: "breaks", tolerant: "breaks", says: "Its database column holds 100. Saving the order fails." } },
];

export type Marks = Partial<Record<`${RowId}-${Dir}`, Call>>;
export interface State { marks: Marks; client: Client; released: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "mark"; row: RowId; dir: Dir; call: Call }
  | { type: "client"; value: Client }
  | { type: "release" }
  | { type: "reset" };
export const init = (): State => ({ marks: {}, client: "strict", released: false, prediction: null });

export interface Outcome { row: RowId; dir: Dir; mark: Call; truth: Call; says: string }
export interface Result { list: Outcome[]; right: number; released: number; stopped: number; held: number; flips: number }
export function result(s: State): Result {
  const list: Outcome[] = [];
  for (const r of ROWS) for (const dir of ["in", "out"] as const) {
    const mark = s.marks[`${r.id}-${dir}`];
    if (!mark) continue;
    const c = r[dir];
    list.push({ row: r.id, dir, mark, truth: c[s.client], says: s.client === "tolerant" ? c.saysTolerant ?? c.says : c.says });
  }
  return {
    list,
    right: list.filter((o) => o.mark === o.truth).length,
    released: list.filter((o) => o.mark === "safe").length,
    stopped: list.filter((o) => o.mark === "safe" && o.truth === "breaks").length,
    held: list.filter((o) => o.mark === "breaks" && o.truth === "safe").length,
    flips: ROWS.filter((r) => r.in[s.client] !== r.out[s.client]).length,
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "mark": return { ...s, marks: { ...s.marks, [`${a.row}-${a.dir}`]: a.call } };
    case "client": return { ...s, client: a.value };
    case "release": return Object.keys(s.marks).length ? { ...s, released: true } : s;
    case "reset": return init();
  }
}
