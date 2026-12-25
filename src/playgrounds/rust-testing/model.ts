// Test places playground: one small billing library, five changes, three places for a test.
//
// Purpose. After this, the reader can answer: "Where does a Rust test have to live to notice this
// change?" A test in the file sees private parts and cannot see a missing export. A test in
// tests/ and an example in the docs see what a user sees, and only that. An example that is run
// goes out of date loudly, one that is only text goes out of date in silence.
//
// All outcomes and error codes come from running these five changes with cargo and rustc 1.90.

export type Change = "round" | "export" | "args" | "result" | "rename";
export type Doc = "none" | "text" | "prints" | "asserts";
export type Place = "unit" | "outside" | "doc";
export type Guess = "unit" | "outer" | "all";
export const ANSWER: Guess = "outer";

export interface Fact { label: string; diff: string; user: string; hurts: boolean; unit: string | null; outside: string | null; prints: string | null; asserts: string | null }
/** Per change: what a user meets, and how each kind of test fails (null: it passes). */
export const CHANGES: Record<Change, Fact> = {
  export: {
    label: "Drop the export", diff: "- pub use prorate::prorate;", hurts: true, user: "Their build stops: the function cannot be reached.",
    unit: null, outside: "error[E0603]: module `prorate` is private", prints: "error[E0603]: module `prorate` is private", asserts: "error[E0603]: module `prorate` is private",
  },
  args: {
    label: "Add an argument", diff: "+ pub fn prorate(cents, days_used, days, rounding)", hurts: true, user: "Their build stops until they edit every call.",
    unit: null, outside: "error[E0061]: this function takes 4 arguments but 3 arguments were supplied", prints: "error[E0061]: this function takes 4 arguments but 3 arguments were supplied", asserts: "error[E0061]: this function takes 4 arguments but 3 arguments were supplied",
  },
  result: {
    label: "Bill one day more", diff: "+ div_round(cents * (days_used + 1), days)", hurts: true, user: "It builds, and every invoice is too high.",
    unit: null, outside: "assertion failed: 3096 is not 2999", prints: null, asserts: "assertion failed: 1100 is not 1000",
  },
  round: {
    label: "Round down", diff: "- (a + b / 2) / b   + a / b", hurts: true, user: "It builds, and some invoices are a cent too low.",
    unit: "assertion failed: 2 is not 3", outside: null, prints: null, asserts: null,
  },
  rename: {
    label: "Rename a private helper", diff: "- fn div_round   + fn divide", hurts: false, user: "They notice nothing.",
    unit: "error[E0425]: cannot find function `div_round` in this scope", outside: null, prints: null, asserts: null,
  },
};
export const ORDER: Change[] = ["export", "args", "result", "round", "rename"];

export interface Result { place: Place; status: "passes" | "fails" | "absent" | "not run"; detail: string }
export type Verdict = "caught" | "escaped" | "alarm" | "quiet";
export interface Row { change: Change; verdict: Verdict; by: Place[] }
export interface State { change: Change; unit: boolean; outside: boolean; doc: Doc; ran: boolean; history: Row[]; runs: number; guess: Guess | null; revealed: boolean; done: string[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "change"; change: Change }
  | { type: "unit"; on: boolean } | { type: "outside"; on: boolean } | { type: "doc"; doc: Doc }
  | { type: "run" } | { type: "reset" };

export function results(s: Pick<State, "change" | "unit" | "outside" | "doc">): Result[] {
  const f = CHANGES[s.change];
  const one = (place: Place, on: boolean, fail: string | null): Result =>
    !on ? { place, status: "absent", detail: "no test here" } : { place, status: fail ? "fails" : "passes", detail: fail ?? "ok" };
  const doc: Result = s.doc === "text" ? { place: "doc", status: "not run", detail: "a text block is never compiled" }
    : one("doc", s.doc !== "none", s.doc === "none" ? null : f[s.doc]);
  return [one("unit", s.unit, f.unit), one("outside", s.outside, f.outside), doc];
}

export function verdict(s: Pick<State, "change" | "unit" | "outside" | "doc">): Verdict {
  const red = results(s).some((r) => r.status === "fails");
  const { hurts } = CHANGES[s.change];
  return hurts ? (red ? "caught" : "escaped") : red ? "alarm" : "quiet";
}

/** The example in the docs no longer matches the code, and no test says so. */
export const staleDoc = (s: Pick<State, "change" | "doc">): boolean =>
  (s.doc === "text" && ["export", "args", "result"].includes(s.change)) || (s.doc === "prints" && s.change === "result");

export const CHALLENGES = [
  { id: "escape", text: "Let a change reach users while every test passes." },
  { id: "inside", text: "Run all three kinds, and find the harmful change that only the test in the file notices." },
  { id: "alarm", text: "Get a red test for a change that no user would notice." },
  { id: "stale", text: "Leave a wrong example in the docs, with no test failing at it." },
  { id: "all", text: "Pick a setup and run all five changes with it. No harmful one may escape." },
];

export const init = (): State => ({ change: "round", unit: true, outside: false, doc: "none", ran: false, history: [], runs: 0, guess: null, revealed: false, done: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "change": return { ...s, change: a.change, ran: false };
    // A different setup starts a new table, so that its rows can be compared.
    case "unit": return { ...s, unit: a.on, ran: false, history: [] };
    case "outside": return { ...s, outside: a.on, ran: false, history: [] };
    case "doc": return { ...s, doc: a.doc, ran: false, history: [] };
    case "run": {
      const v = verdict(s);
      const by = results(s).filter((r) => r.status === "fails").map((r) => r.place);
      const history = [...s.history.filter((h) => h.change !== s.change), { change: s.change, verdict: v, by }].sort((x, y) => ORDER.indexOf(x.change) - ORDER.indexOf(y.change));
      const all = s.unit && s.outside && (s.doc === "prints" || s.doc === "asserts");
      const won = [
        v === "escaped" && "escape",
        all && by.length === 1 && by[0] === "unit" && CHANGES[s.change].hurts && "inside",
        v === "alarm" && "alarm",
        staleDoc(s) && "stale",
        history.length === ORDER.length && !history.some((h) => h.verdict === "escaped") && "all",
      ].filter((x): x is string => !!x);
      return { ...s, ran: true, runs: s.runs + 1, history, revealed: s.revealed || (s.change === "export" && s.unit && (s.outside || s.doc !== "none")), done: [...new Set([...s.done, ...won])] };
    }
    case "reset": return init();
  }
}
