// Purpose: after this, the reader can answer: "What does a type parameter buy me, and when does
// it buy nothing?"
//
// One insight: a type parameter links an input to an output. The reader builds the signature of
// indexById from three slots (what goes in, what comes out, what T must have) while four callers
// use it. Two callers are right and two contain a real bug. Only a signature where the same T
// stands on both sides, with the smallest constraint the body needs, passes the good callers and
// flags the bad ones. T in the return only is a cast in disguise, and T in one place links nothing.
//
// The verdicts below are plain rules. The test file compiles the generated source for every
// combination with the real TypeScript compiler and checks that the rules agree with it.

export type Param = "any" | "unknown" | "T";
export type Returns = "any" | "unknown" | "T";
export type Constraint = "none" | "id" | "Invoice";
export type TypeArgs = "inferred" | "written";
export type CallId = "invoices" | "credits" | "creditsBug" | "ratesBug";

export interface Signature { param: Param; returns: Returns; constraint: Constraint; args: TypeArgs }

export const CALL_IDS: CallId[] = ["invoices", "credits", "creditsBug", "ratesBug"];

interface Row { [field: string]: string | number }
/** What the database really returns. Types never change any of this. */
export const DATA: Record<"invoices" | "creditNotes" | "taxRates", Row[]> = {
  invoices: [{ id: "in_81", totalCents: 4900 }],
  creditNotes: [{ id: "cn_12", amountCents: 1200 }],
  taxRates: [{ code: "de", percent: 19 }],
};

export const CALLS: Record<CallId, {
  title: string; rows: keyof typeof DATA; type: string; written: string; key: string; field: string; bug: string | null;
}> = {
  invoices: { title: "Invoice total", rows: "invoices", type: "Invoice", written: "Invoice", key: "in_81", field: "totalCents", bug: null },
  credits: { title: "Credit note amount", rows: "creditNotes", type: "CreditNote", written: "CreditNote", key: "cn_12", field: "amountCents", bug: null },
  creditsBug: { title: "Credit note, copied line", rows: "creditNotes", type: "CreditNote", written: "Invoice", key: "cn_12", field: "totalCents",
    bug: "Credit notes have amountCents, not totalCents." },
  ratesBug: { title: "Tax rate", rows: "taxRates", type: "TaxRate", written: "TaxRate", key: "de", field: "percent",
    bug: "Tax rates have a code and no id, so every key is undefined." },
};

const CONSTRAINT: Record<Constraint, string> = { none: "", id: " extends { id: string }", Invoice: " extends Invoice" };

/** How many times T stands in the signature, not counting its declaration. */
export const uses = (s: Signature) => (s.param === "T" ? 1 : 0) + (s.returns === "T" ? 1 : 0);

export function signatureText(s: Signature): string {
  const decl = uses(s) ? `<T${CONSTRAINT[s.constraint]}>` : "";
  return `function indexById${decl}(rows: ${s.param}[]): Map<string, ${s.returns}>`;
}

export function callText(s: Signature, id: CallId): string {
  const c = CALLS[id];
  const arg = uses(s) && s.args === "written" ? `<${c.written}>` : "";
  return `indexById${arg}(${c.rows}).get("${c.key}")?.${c.field}`;
}

/** The whole program as real TypeScript. The body and each call sit on a line of their own. */
export function source(s: Signature): string {
  return [
    "type Invoice = { id: string; totalCents: number };",
    "type CreditNote = { id: string; amountCents: number };",
    "type TaxRate = { code: string; percent: number };",
    "declare const invoices: Invoice[]; declare const creditNotes: CreditNote[]; declare const taxRates: TaxRate[];",
    `${signatureText(s)} {`,
    `  const byId = new Map<string, ${s.returns}>();`,
    "  for (const row of rows) byId.set(row.id, row);",
    "  return byId;",
    "}",
    ...CALL_IDS.map((id) => `${callText(s, id)};`),
    "export {};",
  ].join("\n");
}
export const BODY_LINE = 7;
export const CALL_LINE = 10;

const FIELDS: Record<string, string[]> = { Invoice: ["id", "totalCents"], CreditNote: ["id", "amountCents"], TaxRate: ["code", "percent"], "{ id: string; }": ["id"] };
const has = (type: string, field: string) => FIELDS[type].includes(field);

/** The error the compiler reports inside the function, or null. */
export function bodyError(s: Signature): string | null {
  if (s.param === "unknown") return "'row' is of type 'unknown'.";
  if (s.param === "T" && s.constraint === "none") return "Property 'id' does not exist on type 'T'.";
  return null;
}

function meets(type: string, c: Constraint): boolean {
  if (c === "none") return true;
  return c === "id" ? has(type, "id") : has(type, "id") && has(type, "totalCents");
}

/** The error the compiler reports on one call, or null. */
export function callError(s: Signature, id: CallId): string | null {
  const c = CALLS[id];
  const need = s.constraint === "Invoice" ? "Invoice" : "{ id: string; }";
  let value: string = s.returns;
  if (uses(s)) {
    if (s.args === "written") {
      if (!meets(c.written, s.constraint)) return `Type '${c.written}' does not satisfy the constraint '${need}'.`;
      if (s.param === "T" && c.written !== c.type) return `Argument of type '${c.type}[]' is not assignable to parameter of type '${c.written}[]'.`;
      if (s.returns === "T") value = c.written;
    } else if (s.param === "T") {
      if (!meets(c.type, s.constraint)) return `Argument of type '${c.type}[]' is not assignable to parameter of type '${need}[]'.`;
      if (s.returns === "T") value = c.type;
    } else {
      // nothing to infer T from: it falls back to its constraint, or unknown
      value = s.constraint === "none" ? "unknown" : need;
    }
  }
  if (value === "any") return null;
  if (value === "unknown") return `Property '${c.field}' does not exist on type '{}'.`;
  return has(value, c.field) ? null : `Property '${c.field}' does not exist on type '${value}'.`;
}

/** What the call gives at run time. The signature is not an input: types are erased. */
export function runtime(id: CallId): string | number | undefined {
  const c = CALLS[id];
  const byId = new Map<unknown, Row>();
  for (const row of DATA[c.rows]) byId.set(row.id, row);
  return byId.get(c.key)?.[c.field];
}

export type Verdict = "passes" | "caught" | "missed" | "falseAlarm";
export function verdict(s: Signature, id: CallId): Verdict {
  const err = callError(s, id) !== null;
  if (CALLS[id].bug) return err ? "caught" : "missed";
  return err ? "falseAlarm" : "passes";
}

export function score(s: Signature) {
  const v = CALL_IDS.map((id) => verdict(s, id));
  const n = (k: Verdict) => v.filter((x) => x === k).length;
  return { caught: n("caught"), missed: n("missed"), falseAlarms: n("falseAlarm"), body: bodyError(s) !== null };
}

export type Link = "none" | "input" | "output" | "linked";
export const link = (s: Signature): Link =>
  s.param === "T" ? (s.returns === "T" ? "linked" : "input") : s.returns === "T" ? "output" : "none";

/* ---------------- playground state ---------------- */

export type Predict = "error" | "silent" | "runtime";
export const PREDICT_ANSWER: Predict = "silent";
export type ChallengeId = "silent" | "disguise" | "perfect" | "greedy";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "silent", text: "See both bugs pass with zero compile errors." },
  { id: "disguise", text: "Put T in the return only, and write the type arguments by hand." },
  { id: "perfect", text: "Catch both bugs with T inferred, no false alarm and no error in the body." },
  { id: "greedy", text: "Ask for more than the body needs, and break a caller that was right." },
];

export interface State { sig: Signature; predict: Predict | null; done: ChallengeId[] }
export type Action =
  | { type: "param"; value: Param }
  | { type: "returns"; value: Returns }
  | { type: "constraint"; value: Constraint }
  | { type: "args"; value: TypeArgs }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const START: Signature = { param: "any", returns: "any", constraint: "none", args: "inferred" };

function reached(s: Signature): ChallengeId[] {
  const r = score(s);
  const out: ChallengeId[] = [];
  if (r.missed === 2 && !r.body && r.falseAlarms === 0) out.push("silent");
  if (link(s) === "output" && s.args === "written") out.push("disguise");
  if (s.args === "inferred" && r.caught === 2 && r.falseAlarms === 0 && !r.body) out.push("perfect");
  if (link(s) === "linked" && s.constraint === "Invoice" && r.falseAlarms > 0) out.push("greedy");
  return out;
}

export const init = (): State => ({ sig: START, predict: null, done: reached(START) });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.done.includes("disguise") ? s : { ...s, predict: a.value };
    default: {
      const sig = { ...s.sig, [a.type]: a.value } as Signature;
      return { ...s, sig, done: [...new Set([...s.done, ...reached(sig)])] };
    }
  }
}
