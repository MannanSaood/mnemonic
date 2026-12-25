// Dataclass playground: a billing job puts invoice lines into a Counter to merge equal ones.
//
// Purpose. After this, the reader can answer: "When are two of these the same? May one change?
// Does each instance get its own list?" and say which option of @dataclass settles each.
// @dataclass writes the methods from the fields. eq and frozen together decide what __hash__ is,
// and that decides whether a line can be merged at all.
//
// Every outcome was compared with a run in CPython 3.13, error texts included.
// Plain state + a pure step function, so it can be tested without a browser.

export type Default = "literal" | "object" | "factory";
export interface Options { eq: boolean; frozen: boolean; currency: boolean; lines: Default }

export interface Line { plan: string; cents: number; currency: "USD" | "EUR" }
/** Three things that were sold: two equal ones, and the same plan at the same number in euros. */
export const SOLD: Line[] = [
  { plan: "Team", cents: 3000, currency: "USD" },
  { plan: "Team", cents: 3000, currency: "USD" },
  { plan: "Team", cents: 3000, currency: "EUR" },
];

/* ---------------- what @dataclass writes ---------------- */

export type HashKind = "fields" | "none" | "identity";
export const hashKind = (o: Options): HashKind => (!o.eq ? "identity" : o.frozen ? "fields" : "none");

export interface Method { name: string; by: "written" | "inherited" | "none"; does: string }
export function methods(o: Options): Method[] {
  const fields = o.currency ? "plan, cents, currency" : "plan, cents";
  const h = hashKind(o);
  return [
    { name: "__init__", by: "written", does: "takes plan, cents, currency" },
    { name: "__repr__", by: "written", does: "shows all three fields" },
    { name: "__eq__", by: o.eq ? "written" : "inherited", does: o.eq ? `compares ${fields}` : "equal only to itself" },
    { name: "__hash__", by: h === "fields" ? "written" : h === "none" ? "none" : "inherited", does: h === "fields" ? `hashes ${fields}` : h === "none" ? "set to None, so not hashable" : "one hash per object" },
    { name: "__setattr__", by: o.frozen ? "written" : "inherited", does: o.frozen ? "refuses every assignment" : "stores the new value" },
  ];
}

export function source(o: Options): string[] {
  const args = [...(o.eq ? [] : ["eq=False"]), ...(o.frozen ? ["frozen=True"] : [])];
  const lines = { literal: "lines: list = []", object: "lines: Basket = Basket()", factory: "lines: list = field(default_factory=list)" }[o.lines];
  return [
    `@dataclass${args.length ? `(${args.join(", ")})` : ""}`, "class Line:", "    plan: str", "    cents: int",
    `    currency: str${o.currency ? "" : " = field(compare=False)"}`, "", "@dataclass", "class Invoice:", `    ${lines}`,
  ];
}

/* ---------------- running the billing job ---------------- */

export interface Row { line: Line; quantity: number }
export interface Outcome {
  /** the class statement itself failed, so nothing else ran */
  classError: string | null;
  /** Counter(sold), or the error it raised */
  rows: Row[] | null;
  mergeError: string | null;
  /** later code runs line.cents = 2500 */
  assign: "changed" | "refused" | null;
  /** lines on the April invoice after one was added to March */
  april: number | null;
  /** the bill has two rows, $30 twice and EUR 30 once */
  billOk: boolean;
}

const same = (a: Line, b: Line, o: Options) => a.plan === b.plan && a.cents === b.cents && (!o.currency || a.currency === b.currency);

export function outcome(o: Options): Outcome {
  if (o.lines === "literal") {
    return { classError: "ValueError: mutable default <class 'list'> for field lines is not allowed: use default_factory", rows: null, mergeError: null, assign: null, april: null, billOk: false };
  }
  let rows: Row[] | null = null;
  const h = hashKind(o);
  if (h !== "none") {
    rows = [];
    for (const line of SOLD) {
      const hit = h === "fields" ? rows.find((r) => same(r.line, line, o)) : undefined;
      if (hit) hit.quantity += 1; else rows.push({ line, quantity: 1 });
    }
  }
  return {
    classError: null, rows, mergeError: rows ? null : "TypeError: unhashable type: 'Line'",
    assign: o.frozen ? "refused" : "changed", april: o.lines === "object" ? 1 : 0,
    billOk: rows?.length === 2,
  };
}

export const allGood = (r: Outcome) => r.billOk && r.assign === "refused" && r.april === 0;

/* ---------------- state ---------------- */

export interface Run { key: string; options: Options; outcome: Outcome }
export type Guess = "merged" | "apart" | "error";
export interface State { options: Options; guess: Guess | null; last: Run | null; runs: Run[] }
export type Action =
  | { type: "eq"; on: boolean }
  | { type: "frozen"; on: boolean }
  | { type: "currency"; on: boolean }
  | { type: "lines"; lines: Default }
  | { type: "run" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const init = (): State => ({ options: { eq: true, frozen: false, currency: true, lines: "factory" }, guess: null, last: null, runs: [] });

/** The question is about plain @dataclass, with no options. */
export const revealed = (s: State) => s.runs.some((r) => r.options.eq && !r.options.frozen && r.outcome.mergeError !== null);

export interface Challenge { id: string; text: string; met: (s: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "apart", text: "Make a bill with three rows. Equal lines are not merged, and no error says so.", met: (s) => s.runs.some((r) => r.outcome.rows?.length === 3) },
  { id: "money", text: "Charge the euro line in dollars.", met: (s) => s.runs.some((r) => r.outcome.rows?.length === 1) },
  { id: "shared", text: "Add a line to the March invoice and find it on April's too.", met: (s) => s.runs.some((r) => r.outcome.april === 1) },
  { id: "good", text: "Get the right bill, a line that cannot change, and a separate list for each invoice.", met: (s) => s.runs.some((r) => allGood(r.outcome)) },
];

export function step(s: State, a: Action): State {
  const set = (o: Partial<Options>): State => ({ ...s, last: null, options: { ...s.options, ...o } });
  switch (a.type) {
    case "reset": return init();
    case "eq": return set({ eq: a.on });
    case "frozen": return set({ frozen: a.on });
    case "currency": return set({ currency: a.on });
    case "lines": return set({ lines: a.lines });
    case "guess": return s.guess || revealed(s) ? s : { ...s, guess: a.guess };
    case "run": {
      const o = s.options, run: Run = { key: `${o.eq}|${o.frozen}|${o.currency}|${o.lines}`, options: { ...o }, outcome: outcome(o) };
      return { ...s, last: run, runs: [...s.runs.filter((r) => r.key !== run.key), run] };
    }
  }
}

export const money = (l: Line, quantity = 1) => `${l.currency === "USD" ? "$" : "€"}${((l.cents * quantity) / 100).toFixed(2)}`;
