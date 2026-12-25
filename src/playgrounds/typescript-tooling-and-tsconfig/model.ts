// Purpose: after this, the reader can answer: "My build is green. Which mistakes can still be in it?"
//
// One insight: turning TypeScript into JavaScript and checking the types are two jobs. A tool that
// only strips types passes every mistake. When tsc runs too, the options decide what it looks for:
// strict is a set of switches, and an array lookup needs one more.
//
// The tests compile this file with the TypeScript compiler for every setting, compare the errors,
// and run the emitted JavaScript to compare what customers see.

export type BugId = "fee" | "email" | "title" | "retry" | "oldest";
export type Flag = "noImplicitAny" | "strictNullChecks" | "useUnknownInCatchVariables" | "noUncheckedIndexedAccess";
export type Flags = Record<Flag, boolean>;

export const BUGS: BugId[] = ["fee", "email", "title", "retry", "oldest"];
/** The switches shown here. strict turns on the first three, and some more that this file has no use for. */
export const STRICT: Flag[] = ["noImplicitAny", "strictNullChecks", "useUnknownInCatchVariables"];
export const FLAGS: Flag[] = [...STRICT, "noUncheckedIndexedAccess"];

export const PRELUDE = [
  "type Invoice = { id: string; cents: number; fee: string; email: string | null };",
  'function send(i: Invoice): void { throw "gateway timeout"; }',
].join("\n");

export interface Bug {
  request: string; // what the customer or the job does
  bad: string; good: string; // one function, before and after the fix
  code: string; message: string; // what tsc says
  live: string; // what the bad version does in production
  crash: boolean;
}

export const BUG: Record<BugId, Bug> = {
  fee: {
    request: "Pay inv-204: $49.00 and a fee of 30 cents",
    bad: "export function amount(i: Invoice): number { return i.cents + i.fee; }",
    good: "export function amount(i: Invoice): number { return i.cents + Number(i.fee); }",
    code: "TS2322", message: "Type 'string' is not assignable to type 'number'.",
    live: "Charges 490030 cents. 4900 and \"30\" were joined as text.", crash: false,
  },
  email: {
    request: "Mail an invoice of a customer without an email",
    bad: "export function address(i: Invoice): string { return i.email.toLowerCase(); }",
    good: 'export function address(i: Invoice): string { return i.email?.toLowerCase() ?? "print"; }',
    code: "TS18047", message: "'i.email' is possibly 'null'.",
    live: "Cannot read properties of null (reading 'toLowerCase')", crash: true,
  },
  title: {
    request: "Print the title of inv-204",
    bad: "export function title(i) { return i.number.toUpperCase(); }",
    good: "export function title(i: Invoice) { return i.id.toUpperCase(); }",
    code: "TS7006", message: "Parameter 'i' implicitly has an 'any' type.",
    live: "Cannot read properties of undefined (reading 'toUpperCase')", crash: true,
  },
  retry: {
    request: "Send while the gateway times out",
    bad: 'export function status(i: Invoice) { try { send(i); return "sent"; } catch (err) { return err.message.trim(); } }',
    good: 'export function status(i: Invoice) { try { send(i); return "sent"; } catch (err) { return String(err); } }',
    code: "TS18046", message: "'err' is of type 'unknown'.",
    live: "Cannot read properties of undefined (reading 'trim')", crash: true,
  },
  oldest: {
    request: "Show the oldest open invoice of a customer who has none",
    bad: "export function oldest(open: Invoice[]): string { return open[0].id; }",
    good: 'export function oldest(open: Invoice[]): string { return open[0]?.id ?? "none"; }',
    code: "TS2532", message: "Object is possibly 'undefined'.",
    live: "Cannot read properties of undefined (reading 'id')", crash: true,
  },
};

/** Would tsc report this mistake with these options? */
export function reported(id: BugId, f: Flags): boolean {
  switch (id) {
    case "fee": return true;
    case "email": return f.strictNullChecks;
    case "title": return f.noImplicitAny;
    case "retry": return f.useUnknownInCatchVariables;
    // Without strictNullChecks, undefined is part of every type and adding it says nothing.
    case "oldest": return f.noUncheckedIndexedAccess && f.strictNullChecks;
  }
}

/** The wording depends on strictNullChecks for one of them: unknown is described in another way. */
export function errorText(id: BugId, f: Flags): string {
  if (id === "retry" && !f.strictNullChecks) return "TS2339: Property 'message' does not exist on type 'unknown'.";
  return `${BUG[id].code}: ${BUG[id].message}`;
}

export const source = (fixed: BugId[]): string => [PRELUDE, ...BUGS.map((b) => (fixed.includes(b) ? BUG[b].good : BUG[b].bad))].join("\n");

export type Predict = "stops" | "warns" | "passes";
export const PREDICT_ANSWER: Predict = "passes";

export interface Ship { stopped: boolean; errors: BugId[]; live: BugId[]; checked: boolean }

export type ChallengeId = "strip" | "useless" | "strictgap" | "clean";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "strip", text: "Get a green build with all five mistakes in it." },
  { id: "useless", text: "Turn strict on and ship without tsc. See what it changes." },
  { id: "strictgap", text: "Pass tsc with strict on, and still crash for a customer." },
  { id: "clean", text: "Ship a build in which every request works." },
];

export interface State {
  tsc: boolean; flags: Flags; fixed: BugId[]; ship: Ship | null;
  predict: Predict | null; revealed: boolean; done: ChallengeId[];
}
export type Action =
  | { type: "predict"; value: Predict }
  | { type: "tsc"; value: boolean }
  | { type: "flag"; flag: Flag }
  | { type: "strict" }
  | { type: "fix" }
  | { type: "ship" }
  | { type: "reset" };

export const init = (): State => ({
  tsc: false,
  flags: { noImplicitAny: false, strictNullChecks: false, useUnknownInCatchVariables: false, noUncheckedIndexedAccess: false },
  fixed: [], ship: null, predict: null, revealed: false, done: [],
});

export const strictOn = (f: Flags): boolean => STRICT.every((x) => f[x]);
export const openBugs = (s: State): BugId[] => BUGS.filter((b) => !s.fixed.includes(b));
/** What tsc prints now. Nothing when it does not run. */
export const errors = (s: State): BugId[] => (s.tsc ? openBugs(s).filter((b) => reported(b, s.flags)) : []);

function reached(s: State, r: Ship): ChallengeId[] {
  const out: ChallengeId[] = [];
  if (r.stopped) return out;
  if (r.live.length === BUGS.length) out.push("strip");
  if (!s.tsc && strictOn(s.flags)) out.push("useless");
  if (s.tsc && strictOn(s.flags) && r.live.length) out.push("strictgap");
  if (!r.live.length) out.push("clean");
  return out;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "tsc": return { ...s, tsc: a.value, ship: null };
    case "flag": return { ...s, flags: { ...s.flags, [a.flag]: !s.flags[a.flag] }, ship: null };
    case "strict": {
      const on = !strictOn(s.flags);
      const flags = { ...s.flags };
      for (const f of STRICT) flags[f] = on;
      return { ...s, flags, ship: null };
    }
    case "fix": return { ...s, fixed: BUGS.filter((b) => s.fixed.includes(b) || errors(s).includes(b)), ship: null };
    case "ship": {
      const errs = errors(s);
      const ship: Ship = { stopped: errs.length > 0, errors: errs, live: errs.length ? [] : openBugs(s), checked: s.tsc };
      return { ...s, ship, revealed: s.revealed || !s.tsc, done: [...new Set([...s.done, ...reached(s, ship)])] };
    }
  }
}
