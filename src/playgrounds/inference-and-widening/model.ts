// Purpose: after this, the reader can answer: "What type did TypeScript give this value, and why
// does a call that is obviously fine fail once the value moves into a variable?" A literal keeps
// its own type only where it cannot change (a const primitive) or where a type around it asks for
// literals (a parameter, an annotation, satisfies, as const). Everywhere else it widens.
//
// Five declarations from an HTTP client and a feature-flag rollout. The reader picks how each one
// is declared (const or let; nothing, an annotation, as const, satisfies, an as assertion, or the
// literal written inline at the call), predicts the inferred type, then sees it, whether the later
// call compiles, and where the compiler reports the problem.
//
// The inference below is a faithful model of tsc for this subset: string and number literals,
// object literals, array literals, readonly, literal widening for mutable locations, contextual
// typing from a target type, best common type (a union) for arrays, const contexts, satisfies,
// assertions (the comparable relation), and return type inference. Every combination the
// playground can show was checked against tsc 5.9; the results are pinned in the tests.
//
// Plain state + a pure step function, so it can be tested without a browser.

/* ---------------- types ---------------- */

export type Prim = "string" | "number";
export type Named = "Method" | "RequestOptions" | "RolloutStep";

export type Ty =
  | { k: "prim"; p: Prim }
  | { k: "lit"; v: string | number }
  | { k: "union"; ts: Ty[] }
  | { k: "obj"; props: { name: string; type: Ty; readonly: boolean }[] }
  | { k: "array"; el: Ty; readonly: boolean }
  | { k: "tuple"; els: Ty[]; readonly: boolean }
  | { k: "named"; name: Named };

const str: Ty = { k: "prim", p: "string" };
const num: Ty = { k: "prim", p: "number" };
const lit = (v: string | number): Ty => ({ k: "lit", v });
const named = (name: Named): Ty => ({ k: "named", name });

export const METHOD: Ty = named("Method");
export const OPTIONS: Ty = named("RequestOptions");
export const STEPS: Ty = { k: "array", el: named("RolloutStep"), readonly: false };

export const DECLARATIONS = [
  'type Method = "GET" | "POST" | "PUT" | "DELETE";',
  "interface RequestOptions { method: Method; retries: number }",
  'type RolloutStep = number | "all";',
  "declare function send(url: string, opts: RequestOptions): Promise<Response>;",
  "declare function startRollout(flag: string, steps: RolloutStep[]): void;",
];

function resolve(t: Ty): Exclude<Ty, { k: "named" }> {
  if (t.k !== "named") return t;
  switch (t.name) {
    case "Method": return { k: "union", ts: ["GET", "POST", "PUT", "DELETE"].map(lit) };
    case "RequestOptions": return { k: "obj", props: [{ name: "method", type: METHOD, readonly: false }, { name: "retries", type: num, readonly: false }] };
    case "RolloutStep": return { k: "union", ts: [num, lit("all")] };
  }
}

const primOf = (v: string | number): Prim => (typeof v === "string" ? "string" : "number");

/** Print a type the way tsc's hover and error messages print it. */
export function show(t: Ty): string {
  switch (t.k) {
    case "named": return t.name;
    case "prim": return t.p;
    case "lit": return typeof t.v === "string" ? JSON.stringify(t.v) : String(t.v);
    case "union": return t.ts.map(show).join(" | ");
    case "obj": return t.props.length === 0 ? "{}" : `{ ${t.props.map((p) => `${p.readonly ? "readonly " : ""}${p.name}: ${show(p.type)}; `).join("")}}`;
    case "array": {
      const el = t.el.k === "union" ? `(${show(t.el)})` : show(t.el);
      return `${t.readonly ? "readonly " : ""}${el}[]`;
    }
    case "tuple": return `${t.readonly ? "readonly " : ""}[${t.els.map(show).join(", ")}]`;
  }
}

/** A union with duplicates and literals absorbed by their primitive, primitives first (tsc orders by type id). */
export function unionOf(ts: Ty[]): Ty {
  const flat = ts.flatMap((t) => (t.k === "union" ? t.ts : [t]));
  const prims = (["string", "number"] as Prim[]).filter((p) => flat.some((t) => t.k === "prim" && t.p === p));
  const out: Ty[] = prims.map((p) => ({ k: "prim", p }));
  for (const t of flat) {
    if (t.k === "prim") continue;
    if (t.k === "lit" && prims.includes(primOf(t.v))) continue;
    if (!out.some((o) => show(o) === show(t))) out.push(t);
  }
  return out.length === 1 ? out[0] : { k: "union", ts: out };
}

/* ---------------- expressions and inference ---------------- */

export type Ex =
  | { k: "str"; v: string }
  | { k: "num"; v: number }
  | { k: "obj"; props: [string, Ex][] }
  | { k: "arr"; els: Ex[] };

export function exText(e: Ex): string {
  switch (e.k) {
    case "str": return JSON.stringify(e.v);
    case "num": return String(e.v);
    case "obj": return `{ ${e.props.map(([n, v]) => `${n}: ${exText(v)}`).join(", ")} }`;
    case "arr": return `[${e.els.map(exText).join(", ")}]`;
  }
}

function propOf(ctx: Ty | null, name: string): Ty | null {
  if (!ctx) return null;
  const r = resolve(ctx);
  return r.k === "obj" ? r.props.find((p) => p.name === name)?.type ?? null : null;
}

function elemOf(ctx: Ty | null): Ty | null {
  if (!ctx) return null;
  const r = resolve(ctx);
  return r.k === "array" ? r.el : null;
}

/** Does the contextual type ask for literals of this kind? (tsc: isLiteralOfContextualType) */
function contextWantsLiteral(l: Ty & { k: "lit" }, ctx: Ty | null): boolean {
  if (!ctx) return false;
  const r = resolve(ctx);
  if (r.k === "lit") return primOf(r.v) === primOf(l.v);
  if (r.k === "union") return r.ts.some((m) => contextWantsLiteral(l, m));
  return false;
}

/** A literal in a mutable location widens to its primitive unless its context wants literals. */
export function widenFor(t: Ty, ctx: Ty | null): Ty {
  return t.k === "lit" && !contextWantsLiteral(t, ctx) ? { k: "prim", p: primOf(t.v) } : t;
}

/**
 * The type of an expression. `constCtx` is an `as const` context; `ctx` is the contextual type
 * flowing in from a parameter, an annotation, satisfies or an assertion.
 */
export function infer(e: Ex, constCtx: boolean, ctx: Ty | null): Ty {
  switch (e.k) {
    case "str": return lit(e.v);
    case "num": return lit(e.v);
    case "obj": return {
      k: "obj",
      props: e.props.map(([name, v]) => {
        const pctx = propOf(ctx, name);
        // A property can be reassigned later, so it is a mutable location.
        const type = constCtx ? infer(v, true, null) : widenFor(infer(v, false, pctx), pctx);
        return { name, type, readonly: constCtx };
      }),
    };
    case "arr": {
      if (constCtx) return { k: "tuple", els: e.els.map((x) => infer(x, true, null)), readonly: true };
      const ectx = elemOf(ctx);
      // Each element is a mutable location; the element type is the best common type, a union.
      return { k: "array", el: unionOf(e.els.map((x) => widenFor(infer(x, false, ectx), ectx))), readonly: false };
    }
  }
}

/* ---------------- assignability, with the reason tsc gives ---------------- */

export interface Fit { ok: boolean; detail: string | null }
const yes: Fit = { ok: true, detail: null };

/**
 * Is `s` assignable to `t`? With `comparable`, a source union needs only one fitting member,
 * which is the weaker relation tsc uses to accept an `as` assertion.
 */
export function fits(s: Ty, t: Ty, comparable = false): Fit {
  const sr = resolve(s), tr = resolve(t);
  if (sr.k === "union") {
    if (comparable) return sr.ts.some((m) => fits(m, t, true).ok) ? yes : { ok: false, detail: `Type '${show(s)}' is not comparable to type '${show(t)}'.` };
    // tsc names the whole union first, then the member that failed.
    return sr.ts.every((m) => fits(m, t).ok) ? yes : { ok: false, detail: `Type '${show(s)}' is not assignable to type '${show(t)}'.` };
  }
  const no = (): Fit => ({ ok: false, detail: `Type '${show(s)}' is not ${comparable ? "comparable" : "assignable"} to type '${show(t)}'.` });
  if (tr.k === "union") return tr.ts.some((m) => fits(s, m, comparable).ok) ? yes : no();
  if (tr.k === "prim") {
    if (sr.k === "prim") return sr.p === tr.p ? yes : no();
    if (sr.k === "lit") return primOf(sr.v) === tr.p ? yes : no();
    return no();
  }
  if (tr.k === "lit") return sr.k === "lit" && sr.v === tr.v ? yes : no();
  if (tr.k === "obj") {
    if (sr.k !== "obj") return no();
    for (const p of tr.props) {
      if (!sr.props.some((q) => q.name === p.name)) return { ok: false, detail: `Property '${p.name}' is missing in type '${show(s)}' but required in type '${show(t)}'.` };
    }
    for (const p of tr.props) {
      const q = sr.props.find((x) => x.name === p.name)!;
      if (!fits(q.type, p.type, comparable).ok) return { ok: false, detail: `Types of property '${p.name}' are incompatible.` };
    }
    return yes;
  }
  if (tr.k === "array") {
    if (sr.k !== "array" && sr.k !== "tuple") return no();
    if (sr.readonly && !tr.readonly) return { ok: false, detail: `The type '${show(s)}' is 'readonly' and cannot be assigned to the mutable type '${show(t)}'.` };
    const els = sr.k === "array" ? [sr.el] : sr.els;
    for (const el of els) if (!fits(el, tr.el, comparable).ok) return { ok: false, detail: fits(el, tr.el, comparable).detail };
    return yes;
  }
  return no();
}

/* ---------------- the five declarations ---------------- */

export type SnippetId = "method" | "options" | "steps" | "missing" | "factory";
export type Kw = "const" | "let";
export type Mod = "none" | "annotate" | "asConst" | "satisfies" | "assert" | "inline";

export interface Snippet {
  id: SnippetId;
  title: string;
  /** variable or function name */
  name: string;
  expr: Ex;
  /** the type the value must end up as, written in annotations, satisfies and as */
  target: Ty;
  /** a function's return value instead of a variable */
  fn?: boolean;
  /** false when the value itself is a bug (a request with no retries) */
  correct: boolean;
  /** the call that uses the value; `use` is the variable or the inline literal */
  call: (use: string) => string;
  /** what happens in production when the buggy value gets through */
  harm?: string;
}

export const SNIPPETS: Snippet[] = [
  {
    id: "method", title: "An HTTP method", name: "method", expr: { k: "str", v: "GET" }, target: METHOD, correct: true,
    call: (use) => (use === "method" ? "send(url, { method, retries: 3 });" : `send(url, { method: ${use}, retries: 3 });`),
  },
  {
    id: "options", title: "Request options", name: "opts", target: OPTIONS, correct: true,
    expr: { k: "obj", props: [["method", { k: "str", v: "GET" }], ["retries", { k: "num", v: 3 }]] },
    call: (use) => `send(url, ${use});`,
  },
  {
    id: "steps", title: "Rollout steps", name: "steps", target: STEPS, correct: true,
    expr: { k: "arr", els: [{ k: "num", v: 5 }, { k: "num", v: 25 }, { k: "str", v: "all" }] },
    call: (use) => `startRollout("new-checkout", ${use});`,
  },
  {
    id: "missing", title: "A POST that forgot retries", name: "opts", target: OPTIONS, correct: false,
    expr: { k: "obj", props: [["method", { k: "str", v: "POST" }]] },
    call: (use) => `send(url, ${use});`,
    harm: "opts.retries is undefined at runtime. The retry loop `for (let i = 0; i <= opts.retries; i++)` runs zero times, so the request is never sent.",
  },
  {
    id: "factory", title: "Options from a function", name: "defaultOptions", fn: true, target: OPTIONS, correct: true,
    expr: { k: "obj", props: [["method", { k: "str", v: "GET" }], ["retries", { k: "num", v: 3 }]] },
    call: () => "send(url, defaultOptions());",
  },
];

export const SNIPPET = Object.fromEntries(SNIPPETS.map((s) => [s.id, s])) as Record<SnippetId, Snippet>;

export const MODS: { value: Mod; label: string }[] = [
  { value: "none", label: "Nothing" },
  { value: "annotate", label: ": Type" },
  { value: "asConst", label: "as const" },
  { value: "satisfies", label: "satisfies" },
  { value: "assert", label: "as Type" },
  { value: "inline", label: "Inline at the call" },
];

/** Settings the reader can pick for a snippet. A function has no const/let and no inline form. */
export function modsFor(id: SnippetId): Mod[] {
  return SNIPPET[id].fn ? ["none", "annotate", "asConst", "satisfies", "assert"] : MODS.map((m) => m.value);
}
export const kwApplies = (id: SnippetId, mod: Mod) => !SNIPPET[id].fn && mod !== "inline";

/** The source lines for one setting, ready to paste into a .ts file after DECLARATIONS. */
export function source(id: SnippetId, kw: Kw, mod: Mod): string[] {
  const s = SNIPPET[id];
  const e = exText(s.expr), T = show(s.target);
  const suffix = mod === "asConst" ? " as const" : mod === "satisfies" ? ` satisfies ${T}` : mod === "assert" ? ` as ${T}` : "";
  if (mod === "inline") return [s.call(e)];
  if (s.fn) {
    return [`function ${s.name}()${mod === "annotate" ? `: ${T}` : ""} {`, `  return ${e}${suffix};`, "}", s.call(s.name)];
  }
  return [`${kw} ${s.name}${mod === "annotate" ? `: ${T}` : ""} = ${e}${suffix};`, s.call(s.name)];
}

export type Status = "ok" | "rejected" | "caughtDecl" | "caughtCall" | "shipped";

export interface Outcome {
  /** the type the compiler gives the variable, the function's return, or the inline literal */
  type: string;
  declError: string | null;
  callError: string | null;
  /** tsc's second line, the reason */
  detail: string | null;
  status: Status;
  why: string;
}

/** Infer, check and call: what tsc does with one setting. */
export function outcome(id: SnippetId, kw: Kw, mod: Mod): Outcome {
  const s = SNIPPET[id];
  const T = s.target;
  const k: Kw = s.fn ? "let" : kw; // a return type widens like a let
  let ty: Ty;
  let declError: string | null = null, detail: string | null = null;
  const topWiden = (t: Ty) => (k === "let" ? widenFor(t, null) : t);

  switch (mod) {
    case "none": ty = topWiden(infer(s.expr, false, null)); break;
    case "asConst": ty = infer(s.expr, true, null); break; // as const literals never widen
    case "satisfies": {
      const t = infer(s.expr, false, T);
      const f = fits(t, T);
      if (!f.ok) { declError = `Type '${show(t)}' does not satisfy the expected type '${show(T)}'.`; detail = f.detail; }
      ty = topWiden(t);
      break;
    }
    case "annotate": {
      const t = infer(s.expr, false, T);
      const f = fits(t, T);
      if (!f.ok) declError = f.detail;
      ty = T;
      break;
    }
    case "assert": {
      const t = infer(s.expr, false, T);
      if (!fits(t, T, true).ok && !fits(T, t, true).ok) {
        declError = `Conversion of type '${show(t)}' to type '${show(T)}' may be a mistake because neither type sufficiently overlaps with the other.`;
        detail = fits(t, T, true).detail;
      }
      ty = T;
      break;
    }
    case "inline": ty = infer(s.expr, false, T); break;
  }

  // The call. For the method snippet, the value sits in an object literal's method property.
  // tsc checks it even when the declaration already has an error.
  let callError: string | null = null;
  const f = fits(ty, T);
  if (!f.ok) {
    if (id === "method") callError = f.detail;
    else { callError = `Argument of type '${show(ty)}' is not assignable to parameter of type '${show(T)}'.`; detail ??= f.detail; }
  }

  const status: Status = s.correct
    ? (declError || callError ? "rejected" : "ok")
    : declError ? "caughtDecl" : callError ? "caughtCall" : "shipped";
  return { type: show(ty), declError, callError, detail, status, why: explain(s, k, mod, ty) };
}

function explain(s: Snippet, kw: Kw, mod: Mod, ty: Ty): string {
  const shape = s.expr.k;
  switch (mod) {
    case "none":
      if (s.fn) return "A return type is inferred from the returned value, and object properties widen there too: a caller could change them.";
      if (shape === "str") return kw === "const"
        ? "A const can never be reassigned, so it keeps the literal type \"GET\"."
        : "A let can be reassigned later, so the literal widens to string.";
      if (shape === "arr") return "Array elements can be replaced, so each literal widens, and the element type is the union of what is left: the best common type.";
      return `Properties can be reassigned, so each literal property widens, ${kw === "const" ? "even under const. const protects the variable, not what is inside it." : "and let changes nothing more."}`;
    case "asConst":
      return shape === "arr"
        ? "as const keeps every literal and makes the array a readonly tuple. A readonly array cannot go where a mutable one is expected."
        : shape === "obj" ? "as const keeps every literal and marks every property readonly. Readonly properties may still be passed where mutable ones are expected."
          : "as const keeps the literal, even in a let.";
    case "annotate":
      return "The value is checked against the annotation here, and then the variable has exactly the annotated type. What the literal was is forgotten.";
    case "satisfies":
      return shape === "str" && kw === "let"
        ? "satisfies checks \"GET\" against Method, but the variable is still a let, so the result widens to string anyway."
        : `satisfies checks the value here and gives each literal a context: literals that fit a literal union stay literal, the rest widen. The ${s.fn ? "return type" : "variable"} keeps the inferred type ${show(ty)}.`;
    case "assert":
      return "as replaces the inferred type with yours. It refuses only when the two types share nothing, so a value that is missing a field passes.";
    case "inline":
      return "Written at the call, the literal is typed against the parameter, so every literal the parameter needs stays literal. This is contextual typing.";
  }
}

/** Every type a snippet can end up with, in a stable order: the answer options. */
export function candidates(id: SnippetId): string[] {
  const out: string[] = [];
  for (const mod of modsFor(id)) for (const kw of ["let", "const"] as Kw[]) {
    const t = outcome(id, kw, mod).type;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/* ---------------- state ---------------- */

export const key = (id: SnippetId, kw: Kw, mod: Mod) => `${id}|${kwApplies(id, mod) ? kw : "-"}|${mod}`;

export interface Prediction { guess: string; answer: string }

export interface State {
  snippet: SnippetId;
  kw: Kw;
  mod: Mod;
  predictions: Record<string, Prediction>;
  /** settings whose result was shown, predicted or not */
  seen: string[];
}

export type Action =
  | { type: "snippet"; id: SnippetId }
  | { type: "kw"; kw: Kw }
  | { type: "mod"; mod: Mod }
  | { type: "predict"; guess: string }
  | { type: "reveal" }
  | { type: "reset" };

export const init = (): State => ({ snippet: "method", kw: "let", mod: "none", predictions: {}, seen: [] });

export const currentKey = (s: State) => key(s.snippet, s.kw, s.mod);
export const isRevealed = (s: State) => s.seen.includes(currentKey(s));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "snippet": {
      const mod = modsFor(a.id).includes(s.mod) ? s.mod : "none";
      return { ...s, snippet: a.id, mod };
    }
    case "kw": return { ...s, kw: a.kw };
    case "mod": return modsFor(s.snippet).includes(a.mod) ? { ...s, mod: a.mod } : s;
    case "predict": {
      const k = currentKey(s);
      if (s.seen.includes(k)) return s; // a guess after the answer is shown does not count
      const answer = outcome(s.snippet, s.kw, s.mod).type;
      return { ...s, predictions: { ...s.predictions, [k]: { guess: a.guess, answer } }, seen: [...s.seen, k] };
    }
    case "reveal": {
      const k = currentKey(s);
      return s.seen.includes(k) ? s : { ...s, seen: [...s.seen, k] };
    }
    case "reset": return init();
  }
}

/* ---------------- results ---------------- */

const parse = (k: string) => {
  const [id, kw, mod] = k.split("|");
  return outcome(id as SnippetId, (kw === "-" ? "const" : kw) as Kw, mod as Mod);
};

export interface Tally {
  predicted: number;
  right: number;
  seen: number;
  /** correct code rejected at the call, only because a literal widened */
  rejected: number;
  /** the buggy request compiled */
  shipped: number;
}

export function tally(s: State): Tally {
  const preds = Object.values(s.predictions);
  const outs = s.seen.map(parse);
  return {
    predicted: preds.length,
    right: preds.filter((p) => p.guess === p.answer).length,
    seen: outs.length,
    rejected: outs.filter((o) => o.status === "rejected").length,
    shipped: outs.filter((o) => o.status === "shipped").length,
  };
}

export interface Challenge { id: string; text: string; done: (s: State) => boolean }

const seenWith = (s: State, pred: (id: SnippetId, kw: string, mod: Mod, o: Outcome) => boolean) =>
  s.seen.some((k) => { const [id, kw, mod] = k.split("|"); return pred(id as SnippetId, kw, mod as Mod, parse(k)); });

export const CHALLENGES: Challenge[] = [
  { id: "let", text: "Keep the method a let and make the call compile.", done: (s) => seenWith(s, (id, kw, _m, o) => id === "method" && kw === "let" && o.status === "ok") },
  { id: "keep", text: "Make the options object compile while its type still shows \"GET\".", done: (s) => seenWith(s, (id, _k, mod, o) => id === "options" && mod !== "inline" && o.status === "ok" && o.type.includes('"GET"')) },
  { id: "readonly", text: "Find the fix that works for options but breaks the rollout steps.", done: (s) => seenWith(s, (id, _k, mod, o) => id === "steps" && mod === "asConst" && o.status === "rejected") },
  { id: "ship", text: "Find the one way the POST without retries compiles.", done: (s) => seenWith(s, (id, _k, _m, o) => id === "missing" && o.status === "shipped") },
];
