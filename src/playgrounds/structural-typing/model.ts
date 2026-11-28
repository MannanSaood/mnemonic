// Purpose: after this, the reader can answer: "When does TypeScript accept a value whose type
// was declared somewhere else, and what makes it refuse?" Names never matter, only shape. Extra
// fields pass, except in a fresh object literal. A brand puts a name back into the shape.
//
// Six calls from a billing service. The reader predicts, per call, whether the checker accepts
// it, then sees the check explained field by field. Two toggles change the code (brand the ids
// and money; declare the draft with `satisfies`), and a counterfactual switch runs the same six
// calls under nominal rules, as Rust does with newtypes and structs.
//
// The checker below is a faithful model of TypeScript's assignability for this subset:
// primitives, transparent aliases, brands (base & { readonly [uniqueSymbol]: true }), object
// types with required and optional properties, and the excess property check, which runs only
// when the source is a fresh object literal. Weak types, unions, functions and generics are left
// out on purpose; the lesson text covers them.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Mode = "structural" | "nominal";
export type Guess = "accept" | "reject";

export type TypeExpr =
  | { k: "prim"; p: "string" | "number" }
  | { k: "ref"; name: TypeName }
  | { k: "brand"; base: "string" | "number"; tag: string }
  | { k: "obj"; props: Prop[] };

export interface Prop { name: string; type: TypeExpr; optional?: boolean }

export type TypeName = "UserId" | "OrderId" | "Cents" | "OrderRow" | "ChargeRequest";

const str: TypeExpr = { k: "prim", p: "string" };
const num: TypeExpr = { k: "prim", p: "number" };
const ref = (name: TypeName): TypeExpr => ({ k: "ref", name });

/** Declarations. With brands on, the three aliases become branded primitives. */
export function decl(name: TypeName, branded: boolean): TypeExpr {
  switch (name) {
    case "UserId": return branded ? { k: "brand", base: "string", tag: "userIdBrand" } : str;
    case "OrderId": return branded ? { k: "brand", base: "string", tag: "orderIdBrand" } : str;
    case "Cents": return branded ? { k: "brand", base: "number", tag: "centsBrand" } : num;
    case "OrderRow": return { k: "obj", props: [
      { name: "orderId", type: ref("OrderId") }, { name: "amount", type: ref("Cents") }, { name: "currency", type: str },
      { name: "customerEmail", type: str }, { name: "createdAt", type: str },
    ] };
    case "ChargeRequest": return { k: "obj", props: [
      { name: "orderId", type: ref("OrderId") }, { name: "amount", type: ref("Cents") }, { name: "currency", type: str },
      { name: "idempotencyKey", type: str, optional: true },
    ] };
  }
}

/** Source text for a type, as the reader would write it. */
export function show(t: TypeExpr): string {
  if (t.k === "prim") return t.p;
  if (t.k === "ref") return t.name;
  if (t.k === "brand") return `${t.base} & { [${t.tag}] }`;
  return `{ ${t.props.map((p) => `${p.name}${p.optional ? "?" : ""}: ${show(p.type)}`).join("; ")} }`;
}

/** Follow aliases until a structure is reached. Brands and objects are structures. */
export function resolve(t: TypeExpr, branded: boolean): Exclude<TypeExpr, { k: "ref" }> {
  let cur = t;
  while (cur.k === "ref") cur = decl(cur.name, branded);
  return cur;
}

export type RowStatus = "ok" | "missing" | "excess" | "mismatch" | "optional" | "extra" | "name";
export interface Row { field: string; src: string; tgt: string; status: RowStatus; note: string }
export interface Verdict { ok: boolean; rows: Row[]; error: string | null; rule: string }

/** Is a value of type `src` assignable to `tgt`? Structural rules, as tsc applies them here. */
export function leaf(src: TypeExpr, tgt: TypeExpr, branded: boolean): { ok: boolean; note: string } {
  const s = resolve(src, branded), t = resolve(tgt, branded);
  if (t.k === "prim") {
    const base = s.k === "prim" || s.k === "brand" ? (s.k === "prim" ? s.p : s.base) : null;
    if (base === t.p) return { ok: true, note: s.k === "brand" ? `a branded ${base} is still a ${base}` : `${base} is ${base}` };
    return { ok: false, note: `${show(src)} is not a ${t.p}` };
  }
  if (t.k === "brand") {
    if (s.k === "brand" && s.tag === t.tag) return { ok: true, note: `both carry [${t.tag}]` };
    if (s.k === "brand") return { ok: false, note: `${show(src)} has [${s.tag}], not [${t.tag}]` };
    if (s.k === "prim") return { ok: false, note: `a plain ${s.p} has no [${t.tag}] property` };
    return { ok: false, note: "an object is not a branded primitive" };
  }
  // Object targets in field position do not occur in the lesson's subset.
  return { ok: s.k === "obj", note: "object" };
}

export interface Source {
  /** the source type */
  type: TypeExpr;
  /** written as an object literal right here (fresh), or arriving through a variable */
  fresh: boolean;
  /** the name a nominal checker sees for this value */
  nominal: string;
}

export function checkStructural(src: Source, tgt: TypeExpr, tgtName: string, branded: boolean): Verdict {
  const s = resolve(src.type, branded), t = resolve(tgt, branded);
  if (t.k !== "obj") {
    const r = leaf(src.type, tgt, branded);
    const row: Row = { field: "(value)", src: show(src.type), tgt: tgtName, status: r.ok ? "ok" : "mismatch", note: r.note };
    if (r.ok) {
      const alias = src.type.k === "ref" && src.type.name !== tgtName;
      return { ok: true, rows: [row], error: null,
        rule: alias ? `${show(src.type)} and ${tgtName} are two names for ${show(t)}. TypeScript compares what a type is, never what it is called.` : "Same structure, so it fits." };
    }
    return { ok: false, rows: [row], error: `Argument of type '${show(src.type)}' is not assignable to parameter of type '${tgtName}'.`,
      rule: "The brand is a property only the right type has, so the shapes differ." };
  }
  if (s.k !== "obj") return { ok: false, rows: [], error: `'${show(src.type)}' is not an object.`, rule: "Not an object." };
  const rows: Row[] = [];
  let error: string | null = null;
  const srcLabel = show(src.type);
  for (const p of t.props) {
    const sp = s.props.find((x) => x.name === p.name);
    if (!sp) {
      if (p.optional) rows.push({ field: p.name, src: "(absent)", tgt: show(p.type) + "?", status: "optional", note: "optional, so absent is fine" });
      else {
        rows.push({ field: p.name, src: "(absent)", tgt: show(p.type), status: "missing", note: "required and missing" });
        error ??= `Property '${p.name}' is missing in type '${srcLabel}' but required in type '${tgtName}'.`;
      }
      continue;
    }
    const r = leaf(sp.type, p.type, branded);
    rows.push({ field: p.name, src: show(sp.type), tgt: show(p.type) + (p.optional ? "?" : ""), status: r.ok ? "ok" : "mismatch", note: r.note });
    if (!r.ok) error ??= `Types of property '${p.name}' are incompatible.`;
  }
  for (const sp of s.props) {
    if (t.props.some((p) => p.name === sp.name)) continue;
    if (src.fresh) {
      const near = t.props.find((p) => p.name.slice(0, 8) === sp.name.slice(0, 8));
      rows.push({ field: sp.name, src: show(sp.type), tgt: "(not declared)", status: "excess", note: "fresh literal: unknown property" });
      error ??= `Object literal may only specify known properties, but '${sp.name}' does not exist in type '${tgtName}'.${near ? ` Did you mean to write '${near.name}'?` : ""}`;
    } else {
      rows.push({ field: sp.name, src: show(sp.type), tgt: "(not declared)", status: "extra", note: "extra, ignored: not a literal" });
    }
  }
  const ok = error === null;
  const anyExcess = rows.some((r) => r.status === "excess"), anyExtra = rows.some((r) => r.status === "extra");
  const rule = !ok && anyExcess ? "A fresh object literal gets one extra check: every property must be declared in the target. Nothing else can ever read that property, so it is almost always a typo."
    : !ok ? "Every required property of the target must be present with a fitting type."
    : anyExtra ? "Types are open: a value may carry more than the target asks for. Extra properties are only an error in a fresh literal."
    : "Every property the target asks for is there with a fitting type.";
  return { ok, rows, error, rule };
}

export function checkNominal(src: Source, tgt: TypeExpr, tgtName: string): Verdict {
  // Nominal rules (Rust newtypes and structs): types match by declared name. A struct literal
  // names its type and must list exactly its fields.
  const t = resolve(tgt, false);
  if (src.fresh && t.k === "obj") {
    const s = resolve(src.type, false);
    const rows: Row[] = [];
    let error: string | null = null;
    if (s.k !== "obj") return { ok: false, rows, error: "not a struct", rule: "" };
    for (const sp of s.props) {
      if (t.props.some((p) => p.name === sp.name)) continue;
      rows.push({ field: sp.name, src: show(sp.type), tgt: "(no such field)", status: "excess", note: "the struct has no such field" });
      error ??= `struct \`${tgtName}\` has no field named \`${sp.name}\``;
    }
    for (const p of t.props) {
      const sp = s.props.find((x) => x.name === p.name);
      if (!sp) {
        // Rust: optional fields are Option<T> and still have to be written (None).
        rows.push({ field: p.name, src: "(absent)", tgt: p.optional ? `Option<${show(p.type)}>` : show(p.type), status: "missing", note: "every field must be written" });
        error ??= `missing field \`${p.name}\` in initializer of \`${tgtName}\``;
        continue;
      }
      const same = show(sp.type) === show(p.type);
      rows.push({ field: p.name, src: show(sp.type), tgt: show(p.type), status: same ? "ok" : "mismatch", note: same ? "same declared type" : "different declared type" });
      if (!same) error ??= `mismatched types: expected \`${show(p.type)}\`, found \`${show(sp.type)}\``;
    }
    return { ok: error === null, rows, error,
      rule: "A struct literal names its type, and the compiler checks the field list against that one declaration." };
  }
  const ok = src.nominal === tgtName;
  return {
    ok,
    rows: [{ field: "(value)", src: src.nominal, tgt: tgtName, status: ok ? "ok" : "name", note: ok ? "same declared type" : "different declared type, whatever the fields" }],
    error: ok ? null : `mismatched types: expected \`${tgtName}\`, found \`${src.nominal}\``,
    rule: ok ? "Same declared type." : "Nominal rules compare declared names. Same fields or not, a different name is a different type; you convert explicitly.",
  };
}

/* ---------------- the six calls ---------------- */

export type CaseId = "userAsOrder" | "dollars" | "row" | "draft" | "literalTypo" | "missing";

export interface Case {
  id: CaseId;
  title: string;
  /** setup lines shown above the call */
  setup: (st: Pick<State, "satisfies">) => string[];
  call: string;
  target: TypeName;
  /** true when running this call would be a bug in production */
  bug: boolean;
  /** what goes wrong in production if it compiles */
  harm: string;
}

export const CASES: Case[] = [
  {
    id: "userAsOrder", title: "A user id where an order id goes", target: "OrderId", bug: true,
    setup: () => ["// session.userId: UserId"],
    call: "refundOrder(session.userId, amount)",
    harm: "Looks up an order by a user's id: a 404 at best, someone else's order at worst.",
  },
  {
    id: "dollars", title: "Dollars where cents go", target: "Cents", bug: true,
    setup: () => ["// legacy API: invoice.totalDollars: number"],
    call: "chargeCard(card, invoice.totalDollars)",
    harm: "Charges $0.49 for a $49 invoice.",
  },
  {
    id: "row", title: "A database row with extra columns", target: "ChargeRequest", bug: false,
    setup: () => ["// order: OrderRow (5 columns)"],
    call: "createCharge(order)",
    harm: "",
  },
  {
    id: "draft", title: "A draft with a typo, via a variable", target: "ChargeRequest", bug: true,
    setup: (st) => [
      "const draft = {",
      "  orderId, amount, currency: \"EUR\",",
      "  idempotencyKy: requestId,",
      st.satisfies ? "} satisfies ChargeRequest;" : "};",
    ],
    call: "createCharge(draft)",
    harm: "The key is silently dropped. A retried request charges the customer twice.",
  },
  {
    id: "literalTypo", title: "The same typo, inline", target: "ChargeRequest", bug: true,
    setup: () => [],
    call: "createCharge({ orderId, amount, currency: \"EUR\", idempotencyKy: requestId })",
    harm: "The key is silently dropped. A retried request charges the customer twice.",
  },
  {
    id: "missing", title: "A literal missing a field", target: "ChargeRequest", bug: true,
    setup: () => [],
    call: "createCharge({ orderId, amount })",
    harm: "The payment provider rejects a charge with no currency.",
  },
];

export const CASE = Object.fromEntries(CASES.map((c) => [c.id, c])) as Record<CaseId, Case>;

const draftProps: Prop[] = [
  { name: "orderId", type: ref("OrderId") }, { name: "amount", type: ref("Cents") }, { name: "currency", type: str },
  { name: "idempotencyKy", type: str },
];

export function sourceOf(id: CaseId, st: Pick<State, "satisfies">): Source {
  switch (id) {
    case "userAsOrder": return { type: ref("UserId"), fresh: false, nominal: "UserId" };
    case "dollars": return { type: num, fresh: false, nominal: "f64" };
    case "row": return { type: ref("OrderRow"), fresh: false, nominal: "OrderRow" };
    // With `satisfies`, the literal is checked against ChargeRequest where it is written.
    case "draft": return st.satisfies
      ? { type: { k: "obj", props: draftProps }, fresh: true, nominal: "ChargeRequest" }
      : { type: { k: "obj", props: draftProps }, fresh: false, nominal: "Draft" };
    case "literalTypo": return { type: { k: "obj", props: draftProps }, fresh: true, nominal: "ChargeRequest" };
    case "missing": return { type: { k: "obj", props: draftProps.slice(0, 2) }, fresh: true, nominal: "ChargeRequest" };
  }
}

export function verdict(id: CaseId, st: Pick<State, "mode" | "branded" | "satisfies">): Verdict {
  const c = CASE[id];
  const src = sourceOf(id, st);
  return st.mode === "nominal"
    ? checkNominal(src, ref(c.target), c.target)
    : checkStructural(src, ref(c.target), c.target, st.branded);
}

/* ---------------- state ---------------- */

export interface Prediction { guess: Guess; answer: Guess }

export interface State {
  mode: Mode;
  branded: boolean;
  satisfies: boolean;
  selected: CaseId;
  predictions: Partial<Record<CaseId, Prediction>>;
}

export type Action =
  | { type: "select"; id: CaseId }
  | { type: "predict"; id: CaseId; guess: Guess }
  | { type: "mode"; mode: Mode }
  | { type: "brands" }
  | { type: "satisfies" }
  | { type: "reset" };

export const init = (): State => ({ mode: "structural", branded: false, satisfies: false, selected: "userAsOrder", predictions: {} });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "select": return { ...s, selected: a.id };
    case "predict": {
      if (s.predictions[a.id]) return s; // the first guess is locked in
      const answer: Guess = verdict(a.id, s).ok ? "accept" : "reject";
      const predictions = { ...s.predictions, [a.id]: { guess: a.guess, answer } };
      // Move on to the next call nobody has predicted yet.
      const next = CASES.find((c) => !predictions[c.id]);
      return { ...s, predictions, selected: next ? next.id : s.selected };
    }
    case "mode": return { ...s, mode: a.mode };
    case "brands": return { ...s, branded: !s.branded };
    case "satisfies": return { ...s, satisfies: !s.satisfies };
    case "reset": return init();
  }
}

/* ---------------- results ---------------- */

export interface Tally {
  /** bugs the checker lets through under the current settings */
  bugsCompile: CaseId[];
  /** correct code the checker rejects */
  goodRejected: CaseId[];
  bugs: number;
  predicted: number;
  right: number;
}

export function tally(s: State): Tally {
  const bugsCompile: CaseId[] = [], goodRejected: CaseId[] = [];
  for (const c of CASES) {
    const ok = verdict(c.id, s).ok;
    if (c.bug && ok) bugsCompile.push(c.id);
    if (!c.bug && !ok) goodRejected.push(c.id);
  }
  const preds = Object.values(s.predictions) as Prediction[];
  return { bugsCompile, goodRejected, bugs: CASES.filter((c) => c.bug).length, predicted: preds.length, right: preds.filter((p) => p.guess === p.answer).length };
}

export interface Challenge { id: string; text: string; done: (s: State) => boolean }

export const CHALLENGES: Challenge[] = [
  { id: "predict", text: "Predict all six calls.", done: (s) => tally(s).predicted === CASES.length },
  { id: "brands", text: "In TypeScript, make the id and money mix-ups fail to compile.", done: (s) => s.mode === "structural" && !verdict("userAsOrder", s).ok && !verdict("dollars", s).ok },
  { id: "zero", text: "In TypeScript, get to 0 bugs that compile while the database row still fits.", done: (s) => s.mode === "structural" && tally(s).bugsCompile.length === 0 && tally(s).goodRejected.length === 0 },
];
