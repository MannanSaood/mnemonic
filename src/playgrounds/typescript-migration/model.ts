// Purpose: after this, the reader can answer: "Which file do I convert first, and how do I know
// that the migration is done?"
// Core insight: a call is checked only when both sides have types. Convert a file after the files
// it imports, and every mistake shows up in the file you have open. Convert it before, and the
// mistakes wait in a file you had finished. Renaming everything to .ts checks no call at all.
//
// Seven modules of a billing service import each other. Three calls pass the wrong thing.
// Plain state + pure functions, so it can be tested without a browser.

export type Mod = "money" | "db" | "tax" | "invoice" | "mail" | "routes" | "server";
export const MODS: Mod[] = ["server", "routes", "mail", "invoice", "tax", "db", "money"];
export const JOB: Record<Mod, string> = {
  server: "starts the app", routes: "answers requests", mail: "sends invoices", invoice: "adds up an invoice",
  tax: "adds the tax", db: "reads and writes rows", money: "rounds amounts",
};

export interface Call { from: Mod; to: Mod; passes: string; mistake?: string }
/** Who imports whom. Three of the calls pass something the other side does not expect. */
export const CALLS: Call[] = [
  { from: "server", to: "routes", passes: "the app" },
  { from: "routes", to: "invoice", passes: "a list of lines" },
  { from: "routes", to: "mail", passes: "an invoice" },
  { from: "routes", to: "db", passes: "the customer id", mistake: "passes a string, db wants a number" },
  { from: "mail", to: "invoice", passes: "a list of lines", mistake: "passes undefined for an empty order" },
  { from: "invoice", to: "tax", passes: "an amount", mistake: "passes the text \"49.90\", tax wants whole cents" },
  { from: "invoice", to: "money", passes: "an amount" },
  { from: "tax", to: "money", passes: "an amount" },
  { from: "db", to: "money", passes: "an amount" },
];
export const importsOf = (m: Mod) => CALLS.filter((c) => c.from === m);

export interface Step { mod: Mod; found: { call: Call; again: boolean }[] }
export interface Run { typed: Mod[]; steps: Step[]; opened: number }

/** Give one module types. Every mistake in a call that is now checked has to be fixed in the caller. */
export function convert(r: Run, mod: Mod): Run {
  if (r.typed.includes(mod)) return r;
  const typed = [...r.typed, mod];
  const found = CALLS.filter((c) => c.mistake && (c.from === mod || c.to === mod) && typed.includes(c.from) && typed.includes(c.to))
    .map((call) => ({ call, again: call.from !== mod }));
  const reopened = new Set(found.filter((f) => f.again).map((f) => f.call.from)).size;
  return { typed, steps: [...r.steps, { mod, found }], opened: r.opened + 1 + reopened };
}
export const EMPTY: Run = { typed: [], steps: [], opened: 0 };
export const convertAll = (order: Mod[]): Run => order.reduce(convert, EMPTY);
export const LEAVES_FIRST: Mod[] = ["money", "tax", "db", "invoice", "mail", "routes", "server"];
export const ROOT_FIRST: Mod[] = [...LEAVES_FIRST].reverse();

export const isChecked = (r: Run, c: Call) => r.typed.includes(c.from) && r.typed.includes(c.to);
export const checked = (r: Run) => CALLS.filter((c) => isChecked(r, c)).length;
/** Mistakes nobody has seen, inside files that already have types. */
export const hidden = (r: Run) => CALLS.filter((c) => c.mistake && r.typed.includes(c.from) && !r.typed.includes(c.to));
/** Modules a converted file would import without types. */
export const untypedImports = (r: Run, m: Mod) => importsOf(m).filter((c) => !r.typed.includes(c.to)).map((c) => c.to);

/* ---------------- state ---------------- */

export interface State { run: Run; renamed: boolean; strict: boolean; predict: string | null; revealed: boolean; perfect: boolean; sawReopen: boolean; sawEmpty: boolean }
export type Action =
  | { type: "convert"; mod: Mod } | { type: "rename" } | { type: "strict" } | { type: "again" }
  | { type: "predict"; value: string } | { type: "reset" };

export const PREDICT_ANSWER = "0";
export const init = (): State => ({ run: EMPTY, renamed: false, strict: false, predict: null, revealed: false, perfect: false, sawReopen: false, sawEmpty: false });

export const isTs = (s: State, m: Mod) => s.renamed || s.run.typed.includes(m);
/** What noImplicitAny reports: .ts files whose parameters have no type. A .js file is not reported. */
export const implicitAny = (s: State) => (s.strict ? MODS.filter((m) => isTs(s, m) && !s.run.typed.includes(m)) : []);
export const compiles = (s: State) => implicitAny(s).length === 0;
export const finished = (s: State) => s.run.typed.length === MODS.length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "again": return { ...s, run: EMPTY, renamed: false, strict: false };
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "rename": return { ...s, renamed: true, revealed: true };
    case "strict": return { ...s, strict: !s.strict, sawEmpty: s.sawEmpty || (!s.strict && s.renamed && s.run.typed.length < MODS.length) };
    case "convert": {
      const run = convert(s.run, a.mod);
      if (run === s.run) return s;
      const all = run.typed.length === MODS.length;
      return { ...s, run, perfect: s.perfect || (all && run.opened === MODS.length), sawReopen: s.sawReopen || run.steps.some((x) => x.found.some((f) => f.again)) };
    }
  }
}

export const CHALLENGES = [
  { id: "empty", text: "Rename every file, then find the option that shows how little that did." },
  { id: "reopen", text: "Convert a file, and have to open it a second time." },
  { id: "perfect", text: "Convert all 7 and open each file exactly once." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => (id === "empty" ? s.sawEmpty : id === "reopen" ? s.sawReopen : s.perfect);
