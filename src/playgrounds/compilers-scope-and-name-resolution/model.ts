// Scope playground: one small pricing script, run by two interpreters that differ only in when
// they decide what a name means.
//
// Purpose. After this, the reader can answer: "Which declaration does a name mean, and when is
// that settled?" If names are searched for while the script runs, a declaration added later
// changes what an earlier function means. If the text is walked once before the run, each use
// keeps the declaration that was in scope where it was written.
//
// The script is a real syntax tree. `resolve` is the walk before the run; `run` executes the
// tree with frames, and either searches by name ("search") or follows the settled binding
// ("settled"). Plain state + a pure step function, so everything is tested without a browser.

export type Mode = "search" | "settled";
/** Where the merchant's second `let fee = 10` stands inside checkout. */
export type Gap = "none" | "first" | "middle" | "between" | "last";

export interface Name { kind: "name"; text: string; id: string }
export type Expr = { kind: "num"; value: number } | Name | { kind: "add"; left: Expr; right: Expr } | { kind: "call"; fn: Name; arg: Expr | null };
export type Stmt =
  | { kind: "let"; line: string; name: string; init: Expr }
  | { kind: "fn"; line: string; name: string; param: string | null; body: Stmt[] }
  | { kind: "charge"; line: string; expr: Expr }
  | { kind: "return"; line: string; expr: Expr }
  | { kind: "do"; line: string; expr: Expr }
  | { kind: "if"; line: string; test: boolean; body: Stmt[] };

export interface Line { key: string; text: string; indent: number; gap?: Gap; bad?: boolean }

const num = (value: number): Expr => ({ kind: "num", value });
const nm = (text: string, id: string): Name => ({ kind: "name", text, id });
const call = (fn: string, id: string, arg: Expr | null): Expr => ({ kind: "call", fn: nm(fn, id), arg });

export interface Config { gap: Gap; typo: boolean; express: boolean }

/** The script as a tree, with the second declaration where the reader put it. */
export function program({ gap, typo, express }: Config): Stmt[] {
  const extra: Stmt[] = [{ kind: "let", line: "extra", name: "fee", init: num(10) }];
  const at = (g: Gap) => (gap === g ? extra : []);
  return [
    { kind: "let", line: "fee", name: "fee", init: num(2) },
    {
      kind: "fn", line: "checkout", name: "checkout", param: null, body: [
        ...at("first"),
        { kind: "fn", line: "total", name: "total", param: "amount", body: [{ kind: "return", line: "total", expr: { kind: "add", left: nm("amount", "amount"), right: nm("fee", "fee-use") } }] },
        ...at("middle"),
        { kind: "charge", line: "charge1", expr: call("total", "total-1", num(100)) },
        ...at("between"),
        { kind: "charge", line: "charge2", expr: call("total", "total-2", num(100)) },
        ...at("last"),
        { kind: "if", line: "express", test: express, body: [{ kind: "charge", line: "charge3", expr: call(typo ? "totl" : "total", "total-3", num(15)) }] },
      ],
    },
    { kind: "do", line: "go", expr: call("checkout", "go", null) },
  ];
}

/** The same script as text, with the gaps a declaration can go into. */
export function listing({ gap, typo, express }: Config): Line[] {
  const spot = (g: Gap): Line => ({ key: `gap-${g}`, text: gap === g ? "let fee = 10" : "", indent: 1, gap: g });
  return [
    { key: "fee", text: "let fee = 2", indent: 0 },
    { key: "checkout", text: "fn checkout() {", indent: 0 },
    spot("first"),
    { key: "total", text: "fn total(amount) { return amount + fee }", indent: 1 },
    spot("middle"),
    { key: "charge1", text: "charge(total(100))", indent: 1 },
    spot("between"),
    { key: "charge2", text: "charge(total(100))", indent: 1 },
    spot("last"),
    { key: "express", text: `if express { charge(${typo ? "totl" : "total"}(15)) }   // express = ${express}`, indent: 1, bad: typo },
    { key: "end", text: "}", indent: 0 },
    { key: "go", text: "checkout()", indent: 0 },
  ];
}

/* ---------------- the walk before the run ---------------- */

export interface Binding { hops: number; line: string }
export interface Resolved { bindings: Record<string, Binding>; errors: string[]; looked: number }

/** Walk the text once. Every use of a name gets the declaration in scope at that point. */
export function resolve(prog: Stmt[]): Resolved {
  const scopes: Map<string, string>[] = [];
  const out: Resolved = { bindings: {}, errors: [], looked: 0 };
  const use = (n: Name) => {
    for (let hops = 0; hops < scopes.length; hops++) {
      out.looked++;
      const line = scopes[scopes.length - 1 - hops].get(n.text);
      if (line !== undefined) { out.bindings[n.id] = { hops, line }; return; }
    }
    out.errors.push(`unknown name ${n.text}`);
  };
  const expr = (e: Expr): void => {
    if (e.kind === "name") use(e);
    else if (e.kind === "add") { expr(e.left); expr(e.right); }
    else if (e.kind === "call") { use(e.fn); if (e.arg) expr(e.arg); }
  };
  const block = (body: Stmt[], param: string | null, line: string) => {
    scopes.push(new Map(param ? [[param, line]] : []));
    for (const s of body) {
      if (s.kind === "let") { expr(s.init); scopes[scopes.length - 1].set(s.name, s.line); }
      else if (s.kind === "fn") { scopes[scopes.length - 1].set(s.name, s.line); block(s.body, s.param, s.line); }
      else if (s.kind === "if") block(s.body, null, s.line);
      else expr(s.expr);
    }
    scopes.pop();
  };
  block(prog, null, "top");
  return out;
}

/* ---------------- running it ---------------- */

export interface Slot { name: string; value: string }
export interface FrameView { label: string; slots: Slot[]; hit?: string }
export interface Moment { line: string; note: string; frames: FrameView[]; charge?: number; error?: string }
export interface Run { moments: Moment[]; charges: number[]; error: string | null; looked: number }

interface Frame { label: string; vars: { name: string; line: string; value: Val }[]; parent: Frame | null }
type Val = number | { fn: Extract<Stmt, { kind: "fn" }>; env: Frame };
class ScriptError extends Error {}

const WHERE: Record<string, string> = { top: "script", checkout: "checkout", total: "total" };
const FEE_FROM: Record<string, string> = { fee: "the first line", extra: "the new line" };

export function run(cfg: Config, mode: Mode): Run {
  const prog = program(cfg);
  const settled = resolve(prog);
  const out: Run = { moments: [], charges: [], error: null, looked: 0 };
  if (mode === "settled") {
    if (settled.errors.length) {
      out.error = settled.errors[0];
      out.moments.push({ line: "express", note: `Refused before the first line runs: ${out.error}. Nobody was charged.`, frames: [], error: out.error });
      return out;
    }
  }
  const chain = (f: Frame | null, hit?: { frame: Frame; name: string }): FrameView[] => {
    const list: FrameView[] = [];
    for (let s = f; s; s = s.parent) list.push({
      label: s.label, hit: hit?.frame === s ? hit.name : undefined,
      slots: s.vars.map((v) => ({ name: v.name, value: typeof v.value === "number" ? String(v.value) : "function" })),
    });
    return list;
  };
  const note = (line: string, text: string, f: Frame, more: Partial<Moment> = {}, hit?: { frame: Frame; name: string }) =>
    out.moments.push({ line, note: text, frames: chain(f, hit), ...more });

  const get = (n: Name, f: Frame): Val => {
    if (mode === "settled") {
      const b = settled.bindings[n.id];
      let s = f;
      for (let i = 0; i < b.hops; i++) s = s.parent!;
      const v = s.vars.find((x) => x.name === n.text && x.line === b.line)!;
      if (n.text === "fee") note("total", `fee was settled before the run: ${b.hops} scopes out, ${FEE_FROM[b.line]}. It is ${v.value}.`, f, {}, { frame: s, name: n.text });
      return v.value;
    }
    let hops = 0;
    for (let s: Frame | null = f; s; s = s.parent, hops++) {
      out.looked++;
      const v = s.vars.find((x) => x.name === n.text);
      if (!v) continue;
      if (n.text === "fee") note("total", `Searching for fee now. The first match is in ${s.label}, from ${FEE_FROM[v.line]}. It is ${v.value}.`, f, {}, { frame: s, name: n.text });
      return v.value;
    }
    throw new ScriptError(`unknown name ${n.text}`);
  };
  const expr = (e: Expr, f: Frame): number => {
    if (e.kind === "num") return e.value;
    if (e.kind === "name") return get(e, f) as number;
    if (e.kind === "add") return expr(e.left, f) + expr(e.right, f);
    const fn = get(e.fn, f) as Exclude<Val, number>;
    const arg = e.arg ? expr(e.arg, f) : null;
    const inner: Frame = { label: WHERE[fn.fn.line], vars: fn.fn.param ? [{ name: fn.fn.param, line: fn.fn.line, value: arg! }] : [], parent: fn.env };
    return block(fn.fn.body, inner) ?? 0;
  };
  const block = (body: Stmt[], f: Frame): number | undefined => {
    for (const s of body) {
      if (s.kind === "return") return expr(s.expr, f);
      if (s.kind === "let") {
        const value = expr(s.init, f);
        f.vars.push({ name: s.name, line: s.line, value });
        note(s.line, `${f.label} now has a fee of ${value}.`, f, {}, { frame: f, name: s.name });
      } else if (s.kind === "fn") {
        f.vars.push({ name: s.name, line: s.line, value: { fn: s, env: f } });
        note(s.line, `${s.name} is now a name in ${f.label}.`, f, {}, { frame: f, name: s.name });
      } else if (s.kind === "charge") {
        const amount = expr(s.expr, f);
        out.charges.push(amount);
        note(s.line === "charge3" ? "express" : s.line, `The customer is charged ${amount}.`, f, { charge: amount });
      } else if (s.kind === "if") {
        if (s.test) block(s.body, { label: "if block", vars: [], parent: f });
      } else expr(s.expr, f);
    }
  };
  const top: Frame = { label: "script", vars: [], parent: null };
  try { block(prog, top); } catch (e) {
    if (!(e instanceof ScriptError)) throw e;
    out.error = e.message;
    out.moments.push({ line: "express", note: `Stopped: ${e.message}. ${out.charges.length} charges have already gone out.`, frames: chain(top), error: e.message });
  }
  return out;
}

/* ---------------- playground state ---------------- */

export type GoalId = "drift" | "same" | "half";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "drift", text: "Make two identical calls to total charge different amounts." },
  { id: "same", text: "Move the new line so that both interpreters agree on 110." },
  { id: "half", text: "With the typo in, let a customer be charged before the script stops." },
];
export interface State extends Config { mode: Mode; at: number; finished: boolean; goals: Record<GoalId, boolean>; seen: Record<Mode, number[] | null> }
export type Action =
  | { type: "place"; gap: Gap } | { type: "typo" } | { type: "express" } | { type: "mode"; mode: Mode }
  | { type: "step" } | { type: "run" } | { type: "reset" };

export const init = (): State => ({
  gap: "between", typo: false, express: false, mode: "search", at: 0, finished: false,
  goals: { drift: false, same: false, half: false }, seen: { search: null, settled: null },
});

function finish(s: State, r: Run): State {
  const goals = { ...s.goals };
  const [a, b] = r.charges;
  const other = run(s, s.mode === "search" ? "settled" : "search");
  if (r.charges.length >= 2 && a !== b) goals.drift = true;
  if (r.charges.length >= 2 && a === 110 && b === 110 && other.charges[0] === 110 && other.charges[1] === 110) goals.same = true;
  if (r.error && r.charges.length > 0) goals.half = true;
  return { ...s, at: r.moments.length, finished: true, goals, seen: { ...s.seen, [s.mode]: r.charges } };
}
const rewind = (s: State): State => ({ ...s, at: 0, finished: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    // the script itself changed, so what either interpreter did before no longer applies
    case "place": return { ...rewind(s), gap: a.gap, seen: { search: null, settled: null } };
    case "typo": return { ...rewind(s), typo: !s.typo, seen: { search: null, settled: null } };
    case "express": return { ...rewind(s), express: !s.express, seen: { search: null, settled: null } };
    case "mode": return { ...rewind(s), mode: a.mode };
    case "step": {
      const r = run(s, s.mode);
      if (s.finished) return s;
      return s.at + 1 >= r.moments.length ? finish(s, r) : { ...s, at: s.at + 1 };
    }
    case "run": return finish(s, run(s, s.mode));
    case "reset": return init();
  }
}
