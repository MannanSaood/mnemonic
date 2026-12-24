// Type-hints playground: four functions in a row, a hint switch on each, a checker and a run.
//
// Purpose. After this, the reader can answer: "The checker is green and the types are wrong at
// run time. Where did the mistake get through, and which hint would have stopped it?"
// Hints never change a run. The checker compares only what is annotated, so a value from an
// unannotated function is Any and fits everywhere. The hint that matters is at the boundary.
//
// The checker follows mypy's defaults: the body of a function with no annotations is skipped and
// its result is Any. The run follows CPython: "4900" * 3 is "490049004900".
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Fn = "fetch" | "total" | "checkout" | "charge";
export const FNS: Fn[] = ["fetch", "total", "checkout", "charge"];

/** text: the typed client says unit_price is a str. json: the same text out of json.loads.
 *  swapped: the price is a number, but checkout passes the arguments of charge in the wrong order. */
export type Fault = "text" | "json" | "swapped";
export const FAULTS: Fault[] = ["text", "json", "swapped"];

export interface Config { hints: Record<Fn, boolean>; fault: Fault; convert: boolean; quantity: number }

export const UNIT = 4900;
export const CUSTOMER = "cus_81";
export const QTY = { min: 1, max: 5, start: 3 };

/* ---------------- the source ---------------- */

export function source(fn: Fn, c: Config): { def: string; body: string[] } {
  const h = c.hints[fn];
  switch (fn) {
    case "fetch": {
      const raw = c.fault === "json" ? 'json.loads(reply)["unit_price"]' : "catalogue.item(sku).unit_price";
      return { def: h ? "def fetch_price(sku: str) -> int:" : "def fetch_price(sku):", body: [`return ${c.convert ? `int(${raw})` : raw}`] };
    }
    case "total":
      return { def: h ? "def line_total(price: int, quantity: int) -> int:" : "def line_total(price, quantity):", body: ["return price * quantity"] };
    case "checkout":
      return {
        def: h ? "def checkout(customer: str, sku: str, quantity: int) -> None:" : "def checkout(customer, sku, quantity):",
        body: ["total = line_total(fetch_price(sku), quantity)", c.fault === "swapped" ? "charge(total, customer)" : "charge(customer, total)"],
      };
    case "charge":
      return { def: h ? "def charge(customer: str, cents: int) -> None:" : "def charge(customer, cents):", body: ['payments.post(data={"customer": customer, "amount": cents})'] };
  }
}

/* ---------------- the checker ---------------- */

export interface CheckError { fn: Fn; text: string }

export function check(c: Config): CheckError[] {
  const out: CheckError[] = [];
  if (c.hints.fetch && c.fault === "text" && !c.convert) {
    out.push({ fn: "fetch", text: 'Incompatible return value type (got "str", expected "int")  [return-value]' });
  }
  // A call is compared only if the caller's body is checked and the callee says what it wants.
  if (c.hints.checkout && c.hints.charge && c.fault === "swapped") {
    if (c.hints.total) out.push({ fn: "checkout", text: 'Argument 1 to "charge" has incompatible type "int"; expected "str"  [arg-type]' });
    out.push({ fn: "checkout", text: 'Argument 2 to "charge" has incompatible type "str"; expected "int"  [arg-type]' });
  }
  return out;
}

/** What the checker can say about each function. hole: something here went unchecked. */
export function view(fn: Fn, c: Config): { text: string; hole: boolean; error: boolean } {
  if (check(c).some((e) => e.fn === fn)) return { text: "error", hole: false, error: true };
  if (!c.hints[fn]) {
    return { hole: true, error: false, text: { fetch: "body skipped, result is Any", total: "body skipped, result is Any", checkout: "body skipped, its calls are not compared", charge: "body skipped, takes anything" }[fn] };
  }
  if (fn === "fetch" && c.fault === "json" && !c.convert) return { text: "returns Any, believed to be int", hole: true, error: false };
  if (fn === "checkout") {
    if (!c.hints.fetch) return { text: "the price is Any, so it passes as int", hole: true, error: false };
    if (!c.hints.charge) return { text: "charge takes anything, so any order passes", hole: true, error: false };
    if (!c.hints.total) return { text: "the total is Any, so it passes as int", hole: true, error: false };
    return { text: "every call fits", hole: false, error: false };
  }
  return { text: fn === "charge" ? "wants a str and an int" : fn === "fetch" ? "returns int" : "int times int is int", hole: false, error: false };
}

/* ---------------- the run ---------------- */

export type Result = "right" | "wrong" | "rejected";
export interface Run { price: string; total: string; customer: string; amount: string; result: Result; luck: boolean }

/** Never looks at c.hints. That is the point. */
export function run(c: Config): Run {
  const text = c.fault !== "swapped" && !c.convert;
  const price = text ? `"${UNIT}"` : String(UNIT);
  const digits = text ? String(UNIT).repeat(c.quantity) : String(UNIT * c.quantity);
  const total = text ? `"${digits}"` : digits;
  if (c.fault === "swapped") return { price, total, customer: digits, amount: CUSTOMER, result: "rejected", luck: false };
  const right = digits === String(UNIT * c.quantity);
  return { price, total, customer: CUSTOMER, amount: digits, result: right ? "right" : "wrong", luck: right && text };
}

/** Cents as dollars, for numbers of any length. */
export function dollars(cents: string): string {
  const d = cents.padStart(3, "0");
  return `$${d.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${d.slice(-2)}`;
}

/* ---------------- state ---------------- */

export interface Seen { key: string; config: Config; errors: number; run: Run }
const keyOf = (c: Config) => `${FNS.map((f) => (c.hints[f] ? 1 : 0)).join("")}|${c.fault}|${c.convert}|${c.quantity}`;
const see = (c: Config): Seen => ({ key: keyOf(c), config: c, errors: check(c).length, run: run(c) });
export const hinted = (c: Config) => FNS.filter((f) => c.hints[f]).length;

export interface Challenge { id: string; text: string; met: (runs: Seen[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "one", text: "Make the checker report the text price with a hint on one function only.", met: (rs) => rs.some((r) => r.config.fault === "text" && hinted(r.config) === 1 && r.errors > 0) },
  { id: "four", text: "Put hints on all four functions, get no error, and still send a wrong amount.", met: (rs) => rs.some((r) => hinted(r.config) === 4 && r.errors === 0 && r.run.result === "wrong") },
  { id: "swap", text: "Catch the swapped arguments and leave line_total without hints.", met: (rs) => rs.some((r) => r.config.fault === "swapped" && !r.config.hints.total && r.errors > 0) },
  { id: "right", text: "Send the right amount for more than one item.", met: (rs) => rs.some((r) => r.run.result === "right" && r.config.quantity > 1) },
];

export type Guess = "crash" | "right" | "repeat";
export interface State { config: Config; guess: Guess | null; ran: boolean; runs: Seen[] }
export type Action =
  | { type: "hint"; fn: Fn }
  | { type: "fault"; fault: Fault }
  | { type: "convert" }
  | { type: "quantity"; quantity: number }
  | { type: "run" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export function init(): State {
  return {
    config: { hints: { fetch: false, total: true, checkout: true, charge: true }, fault: "text", convert: false, quantity: QTY.start },
    guess: null, ran: false, runs: [],
  };
}

/** Every change re-runs the order once the reader has pressed Run the first time. */
function apply(st: State, config: Config): State {
  if (!st.ran) return { ...st, config };
  const s = see(config);
  return { ...st, config, runs: [...st.runs.filter((r) => r.key !== s.key), s] };
}

export function step(st: State, a: Action): State {
  const c = st.config;
  switch (a.type) {
    case "reset": return init();
    case "hint": return apply(st, { ...c, hints: { ...c.hints, [a.fn]: !c.hints[a.fn] } });
    case "fault": return apply(st, { ...c, fault: a.fault });
    case "convert": return apply(st, { ...c, convert: !c.convert });
    case "quantity": return apply(st, { ...c, quantity: Math.max(QTY.min, Math.min(QTY.max, Math.round(a.quantity))) });
    case "run": return apply({ ...st, ran: true }, c);
    case "guess": return st.guess || st.ran ? st : { ...st, guess: a.guess };
  }
}

/** How many different sets of hints sent exactly what the current configuration sends. */
export function sameRun(st: State): number {
  const now = run(st.config);
  const sets = st.runs.filter((r) => r.config.fault === st.config.fault && r.config.convert === st.config.convert && r.config.quantity === st.config.quantity && r.run.amount === now.amount);
  return new Set(sets.map((r) => FNS.map((f) => r.config.hints[f]).join())).size;
}
