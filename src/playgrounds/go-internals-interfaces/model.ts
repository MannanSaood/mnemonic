// Interface values: a charge service checks orders and stores the result in a variable of type
// error. The reader puts different values into the variable, reads its two words, and then runs a
// batch of orders through three versions of the code.
//
// After this, the reader can answer: when is an interface value nil? (Only when its type word is
// empty. Storing a nil *ValidationError fills the type word, so err != nil is true.)
//
// The words follow runtime.iface: an itab pointer and a data pointer. Addresses are made up.
// Calling a method with a nil pointer receiver is allowed; Error panics because it reads a field.

export type Value = "nil" | "nilptr" | "ptr" | "other";
export const VALUES: { id: Value; code: string }[] = [
  { id: "nil", code: "err = nil" },
  { id: "nilptr", code: "err = (*ValidationError)(nil)" },
  { id: "ptr", code: "err = &ValidationError{…}" },
  { id: "other", code: "err = io.EOF" },
];

export interface Words { type: string | null; data: string | null }
export function pack(v: Value): Words {
  switch (v) {
    case "nil": return { type: null, data: null };
    case "nilptr": return { type: "*ValidationError", data: null };
    case "ptr": return { type: "*ValidationError", data: "0xc000012040" };
    case "other": return { type: "*errors.errorString", data: "0xc000010250" };
  }
}
/** err == nil looks at the type word. An empty type word means there is no value. */
export const isNil = (w: Words): boolean => w.type === null;

export interface Call { ok: boolean; text: string; path: string[] }
/** err.Error() */
export function call(w: Words): Call {
  if (w.type === null) return { ok: false, text: "Panics: there is no itab to find the method in.", path: ["type word 0", "panic"] };
  const path = ["itab", `(${w.type}).Error`, `receiver ${w.data ?? "nil"}`];
  if (w.data === null) return { ok: false, text: "The method is found and called with a nil receiver. It panics when it reads e.Field.", path: [...path, "panic"] };
  return { ok: true, text: w.type === "*ValidationError" ? "Returns \"amount: must be positive\"." : "Returns \"EOF\".", path };
}
/** _, ok := err.(*ValidationError) */
export const asserts = (w: Words): boolean => w.type === "*ValidationError";

// ---------------------------------------------------------------- the batch

/** before: the caller keeps the pointer type. changed: the caller stores it in an error.
 *  fixed: validate itself returns error, with a plain nil. */
export type Version = "before" | "changed" | "fixed";
export interface Order { id: number; amount: number }
export interface Outcome { id: number; valid: boolean; words: Words | null; rejected: boolean }

export const valid = (o: Order): boolean => o.amount > 0;
export function charge(o: Order, v: Version): Outcome {
  const good = valid(o);
  if (v === "before") return { id: o.id, valid: good, words: null, rejected: !good }; // a plain pointer comparison
  const words = pack(good ? (v === "changed" ? "nilptr" : "nil") : "ptr");
  return { id: o.id, valid: good, words, rejected: !isNil(words) };
}

export interface State {
  value: Value;
  tried: Value[];
  called: boolean;
  orders: Order[];
  version: Version;
  ran: Version[];
  found: { typed: boolean; panic: boolean; all: boolean; fixed: boolean };
}
export type Action =
  | { type: "store"; value: Value }
  | { type: "call" }
  | { type: "version"; version: Version }
  | { type: "toggle"; id: number }
  | { type: "reset" };

export const results = (s: State): Outcome[] => s.orders.map((o) => charge(o, s.version));
/** Good orders that the service turned away. */
export const wrongly = (s: State): number => results(s).filter((r) => r.valid && r.rejected).length;

const AMOUNTS = [40, 125, 0, 18, 60, 9];
export const init = (): State => ({
  value: "nil", tried: [], called: false,
  orders: AMOUNTS.map((amount, i) => ({ id: 101 + i, amount })),
  version: "before", ran: [], found: { typed: false, panic: false, all: false, fixed: false },
});

function judge(s: State): State {
  const goods = s.orders.filter(valid).length, bads = s.orders.length - goods, n = wrongly(s);
  return { ...s, found: { ...s.found, all: s.found.all || (goods > 0 && n === goods), fixed: s.found.fixed || (s.version === "fixed" && goods > 0 && bads > 0 && n === 0) } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "store": return { ...s, value: a.value, called: false, tried: s.tried.includes(a.value) ? s.tried : [...s.tried, a.value], found: { ...s.found, typed: s.found.typed || a.value === "nilptr" } };
    case "call": return { ...s, called: true, found: { ...s.found, panic: s.found.panic || (s.value === "nilptr") } };
    case "version": return judge({ ...s, version: a.version, ran: s.ran.includes(a.version) ? s.ran : [...s.ran, a.version] });
    case "toggle": return judge({ ...s, orders: s.orders.map((o, i) => (o.id === a.id ? { ...o, amount: o.amount > 0 ? 0 : AMOUNTS[i] || 75 } : o)) });
    case "reset": return init();
  }
}
