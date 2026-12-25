// Purpose: after this, the reader can answer: "The compiler accepted my call into that package.
// What did it look at, and can the call still fail?"
//
// One insight: the compiler reads tax.d.ts and never opens tax.js. The declaration is a promise about
// the code. While the two agree, a change is stopped before the release. When only the code changes,
// the build passes and the program goes wrong. A second, smaller part: an import used only as a type
// is not in the output, and import type says so for every tool.
//
// The tests write these files to disk, compile them with tsc and run them with Node.js.

export type Shape = "number" | "null" | "promise" | "renamed";
export const SHAPES: Shape[] = ["number", "null", "promise", "renamed"];

export const APP = [
  'import { rateFor } from "./tax.js";',
  "export function total(cents: number, country: string): number {",
  "  return cents + cents * rateFor(country);",
  "}",
].join("\n");
const RATES = "const RATES = { DE: 0.19, AT: 0.2 };";

export interface ShapeInfo {
  label: string; says: string;
  js: string; dts: string;
  error: string | null; // what tsc says about APP when tax.d.ts has this shape
  run: string; ok: boolean; // what total(10000, "CH") does when tax.js has this shape
}
export const SHAPE: Record<Shape, ShapeInfo> = {
  number: {
    label: "a number, always", says: "always returns a number",
    js: `${RATES}\nexport function rateFor(country) { return RATES[country] ?? 0.19; }`,
    dts: "export function rateFor(country: string): number;",
    error: null, run: "11900", ok: true,
  },
  null: {
    label: "null without a rate", says: "returns null for an unknown country",
    js: `${RATES}\nexport function rateFor(country) { return RATES[country] ?? null; }`,
    dts: "export function rateFor(country: string): number | null;",
    error: "TS2531: Object is possibly 'null'.", run: "10000", ok: false,
  },
  promise: {
    label: "a promise", says: "is async now",
    js: `${RATES}\nexport async function rateFor(country) { return RATES[country] ?? 0.19; }`,
    dts: "export function rateFor(country: string): Promise<number>;",
    error: "TS2363: The right-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.", run: "NaN", ok: false,
  },
  renamed: {
    label: "new name: getRate", says: "is called getRate now",
    js: `${RATES}\nexport function getRate(country) { return RATES[country] ?? 0.19; }`,
    dts: "export function getRate(country: string): number;",
    error: "TS2305: Module '\"./tax.js\"' has no exported member 'rateFor'.",
    run: "The requested module './tax.js' does not provide an export named 'rateFor'", ok: false,
  },
};

/** What the customer gets, in words. */
export const OUTCOME: Record<Shape, string> = {
  number: "The invoice says €119.00.",
  null: "The invoice says €100.00. No tax, and no error: null counts as 0 in a sum.",
  promise: "The invoice says NaN. A number times a promise is not a number.",
  renamed: "The program does not start: tax.js has no export with that name.",
};

export type Verdict = "works" | "stopped" | "broken" | "alarm";
export interface Release { code: Shape; decl: Shape; generated: boolean; verdict: Verdict }

export function verdict(code: Shape, decl: Shape): Verdict {
  if (SHAPE[decl].error) return SHAPE[code].ok ? "alarm" : "stopped";
  return SHAPE[code].ok ? "works" : "broken";
}

/* ---------------- the import line ---------------- */

export type Form = "plain" | "type" | "inline";
export type Tool = "tsc" | "verbatim" | "node";
export const FORMS: { id: Form; text: string }[] = [
  { id: "plain", text: 'import { Rate } from "./tax.js";' },
  { id: "type", text: 'import type { Rate } from "./tax.js";' },
  { id: "inline", text: 'import { type Rate } from "./tax.js";' },
];
export const TOOLS: { id: Tool; label: string }[] = [
  { id: "tsc", label: "tsc, default options" },
  { id: "verbatim", label: "tsc with verbatimModuleSyntax" },
  { id: "node", label: "Node.js runs the .ts file" },
];
/** What is left of the line. output null means that the whole line is gone. */
export interface Left { output: string | null; loads: boolean; error: string | null }
export function left(form: Form, tool: Tool): Left {
  if (form === "type" || tool === "tsc") return { output: null, loads: false, error: null };
  if (form === "inline") return { output: 'import {} from "./tax.js";', loads: true, error: null };
  if (tool === "verbatim") return { output: null, loads: false, error: "TS1484: 'Rate' is a type and must be imported using a type-only import when 'verbatimModuleSyntax' is enabled." };
  return { output: 'import { Rate } from "./tax.js";', loads: true, error: "The requested module './tax.js' does not provide an export named 'Rate'" };
}

/* ---------------- playground state ---------------- */

export type Predict = "app" | "decl" | "nothing";
export const PREDICT_ANSWER: Predict = "nothing";
export type ChallengeId = "silent" | "alarm" | "generated" | "import";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "silent", text: "Send an invoice without tax although the build passed." },
  { id: "alarm", text: "Make the compiler reject code that would have worked." },
  { id: "generated", text: "Change tax.js again and have the build stop it, without writing tax.d.ts yourself." },
  { id: "import", text: "Find the import line that every tool removes completely." },
];

export interface State {
  code: Shape; decl: Shape; generated: boolean;
  last: Release | null; releases: Release[];
  form: Form; predict: Predict | null; revealed: boolean; done: ChallengeId[];
}
export type Action =
  | { type: "code"; value: Shape }
  | { type: "decl"; value: Shape }
  | { type: "generated"; value: boolean }
  | { type: "release" }
  | { type: "form"; value: Form }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({
  code: "number", decl: "number", generated: false, last: null, releases: [],
  form: "plain", predict: null, revealed: false, done: [],
});

export const count = (s: State, v: Verdict): number => s.releases.filter((r) => r.verdict === v).length;
const add = (done: ChallengeId[], id: ChallengeId, when: boolean): ChallengeId[] => (when && !done.includes(id) ? [...done, id] : done);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "code": return { ...s, code: a.value, decl: s.generated ? a.value : s.decl, last: null };
    case "decl": return s.generated ? s : { ...s, decl: a.value, last: null };
    case "generated": return { ...s, generated: a.value, decl: a.value ? s.code : s.decl, last: null };
    case "form": return { ...s, form: a.value, done: add(s.done, "import", a.value === "type") };
    case "release": {
      const last: Release = { code: s.code, decl: s.decl, generated: s.generated, verdict: verdict(s.code, s.decl) };
      let done = add(s.done, "silent", last.verdict === "broken" && s.code === "null");
      done = add(done, "alarm", last.verdict === "alarm");
      done = add(done, "generated", s.generated && last.verdict === "stopped");
      return { ...s, last, releases: [...s.releases, last], done, revealed: s.revealed || last.verdict === "broken" };
    }
  }
}
