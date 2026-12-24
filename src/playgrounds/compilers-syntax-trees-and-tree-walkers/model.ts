// Tree-walker playground: one tree of an alert rule, walked three ways.
//
// After this, the reader can answer: what do evaluating, checking and printing a rule have in
// common (each is one walk over the same tree), and why does the moment you visit a node, before,
// between or after its children, decide whether the walk works?
//
// The reader evaluates the tree by hand, clicking nodes: a node refuses until its children have
// values, and an `or` that is already true needs only one. Then they let the machine walk, move
// the visit to another moment and see evaluation fail, print the rule without parentheses and
// watch it change meaning, and let the check find a mistake that evaluation never reaches.
//
// The tree comes from the Pratt parser of that lesson. Plain state + a pure step function.
import { parse, printTop, evaluate, type Expr, type Value } from "../pratt-parsing/model.ts";

export type Walk = "evaluate" | "check" | "print";
export type When = "before" | "between" | "after";
export type HostId = "staging" | "prod" | "quiet";
export const HOSTS: Record<HostId, { label: string; values: Record<string, Value> }> = {
  staging: { label: "Busy staging host", values: { cpu: 0.97, mem: 0.5, errors: 30, requests: 400, env: "staging" } },
  prod: { label: "Busy production host", values: { cpu: 0.97, mem: 0.5, errors: 30, requests: 400, env: "prod" } },
  quiet: { label: "Quiet production host", values: { cpu: 0.05, mem: 0.2, errors: 0, requests: 0, env: "prod" } },
};
const NUMERIC = ["cpu", "mem", "errors", "requests"];

/* ---------------- the tree ---------------- */

export const kids = (e: Expr): Expr[] => (e.kind === "leaf" ? [] : e.kind === "unary" ? [e.x] : [e.left, e.right]);
export const label = (e: Expr): string => (e.kind === "leaf" ? e.tok.text : e.op);

/** Every node, visited before, between or after its children. A unary node has no between, so it goes first. */
export function order(e: Expr, when: When): Expr[] {
  const [a, b] = kids(e);
  if (!a) return [e];
  if (!b) return when === "after" ? [...order(a, when), e] : [e, ...order(a, when)];
  const l = order(a, when), r = order(b, when);
  return when === "before" ? [e, ...l, ...r] : when === "between" ? [...l, e, ...r] : [...l, ...r, e];
}

/* ---------------- evaluate ---------------- */

export type Values = Map<number, Value>;

/** Can this node be computed from the values so far? `null` = yes, else what is missing. */
export function missing(e: Expr, values: Values): string | null {
  if (e.kind === "leaf") return null;
  if (e.kind === "unary") return values.has(e.x.id) ? null : `${e.op} needs the value of ${label(e.x)} first.`;
  const l = values.get(e.left.id);
  if (l !== undefined && decided(e, l)) return null;
  const lack = [e.left, e.right].filter((k) => !values.has(k.id)).map(label);
  return lack.length ? `${e.op} needs the value of ${lack.join(" and ")} first.` : null;
}
/** True when the left side alone gives the answer. */
const decided = (e: Expr, left: Value) => e.kind === "binary" && ((e.op === "and" && left === false) || (e.op === "or" && left === true));

function compute(e: Expr, values: Values, host: Record<string, Value>): { value: Value | null; error: string | null } {
  if (e.kind === "leaf") return evaluate(e, host);
  // Compute one node from its children's values, reusing the evaluator on a tree of depth two.
  const asLeaf = (k: Expr): Expr => {
    const v = values.get(k.id);
    const text = v === undefined ? "true" : JSON.stringify(v);
    return { id: k.id, kind: "leaf", tok: { kind: typeof v === "number" ? "number" : typeof v === "string" ? "string" : "keyword", text, start: 0, end: 0, line: 1, col: 1, why: "", peeks: 0, skipped: 0 } };
  };
  return evaluate(e.kind === "unary" ? { ...e, x: asLeaf(e.x) } : { ...e, left: asLeaf(e.left), right: asLeaf(e.right) }, host);
}

export interface EvalState { values: Values; error: { id: number; message: string } | null; result: Value | null }
/** Values after visiting these nodes in this order. Stops at the first run-time error. */
export function evalNodes(tree: Expr, ids: number[], host: Record<string, Value>): EvalState {
  const byId = new Map(order(tree, "before").map((e) => [e.id, e]));
  const values: Values = new Map();
  for (const id of ids) {
    const e = byId.get(id)!;
    const lack = missing(e, values);
    const r = lack ? { value: null, error: lack } : compute(e, values, host);
    if (r.error !== null) return { values, error: { id, message: r.error }, result: null };
    values.set(id, r.value!);
  }
  return { values, error: null, result: values.get(tree.id) ?? null };
}

/** The next node a tree walker visits, or null when the root has its value. */
export function nextEval(e: Expr, values: Values): Expr | null {
  if (values.has(e.id)) return null;
  if (e.kind === "leaf") return e;
  if (e.kind === "unary") return nextEval(e.x, values) ?? e;
  const l = nextEval(e.left, values);
  if (l) return l;
  if (decided(e, values.get(e.left.id)!)) return e;
  return nextEval(e.right, values) ?? e;
}

/** The nodes the machine visits when it evaluates, in order, up to a run-time error. */
export function evalTrace(tree: Expr, host: Record<string, Value>): number[] {
  const ids: number[] = [];
  for (;;) {
    const s = evalNodes(tree, ids, host);
    if (s.error) return ids;
    const n = nextEval(tree, s.values);
    if (!n) return ids;
    ids.push(n.id);
  }
}

/* ---------------- check ---------------- */

export type Type = "number" | "text" | "true/false" | "?";
export interface CheckState { types: Map<number, Type>; problems: { id: number; message: string }[]; error: { id: number; message: string } | null }

/** Give each visited node a type and collect every problem. A "?" child stays quiet, so one mistake is one message. */
export function checkNodes(tree: Expr, ids: number[]): CheckState {
  const byId = new Map(order(tree, "before").map((e) => [e.id, e]));
  const types = new Map<number, Type>();
  const problems: CheckState["problems"] = [];
  for (const id of ids) {
    const e = byId.get(id)!;
    if (e.kind === "leaf") {
      const k = e.tok.kind, name = e.tok.text;
      const t: Type = k === "number" ? "number" : k === "string" ? "text" : k === "keyword" ? "true/false" : NUMERIC.includes(name) ? "number" : name === "env" ? "text" : "?";
      if (t === "?") problems.push({ id, message: `unknown metric ${name}` });
      types.set(id, t);
      continue;
    }
    const ks = kids(e), got = ks.map((k) => types.get(k.id));
    if (got.includes(undefined)) return { types, problems, error: { id, message: `${e.op} needs the types of ${ks.map(label).join(" and ")} first.` } };
    const equality = e.kind === "binary" && (e.op === "==" || e.op === "!=");
    const logic = e.op === "and" || e.op === "or" || e.op === "not";
    const want: Type = logic ? "true/false" : "number";
    if (equality) {
      if (!got.includes("?") && got[0] !== got[1]) problems.push({ id, message: `${e.op} compares ${got[0]} with ${got[1]}` });
    } else {
      const bad = got.findIndex((t) => t !== want && t !== "?");
      if (bad >= 0) problems.push({ id, message: `${e.op} needs ${want}, but ${label(ks[bad])} is ${got[bad]}` });
    }
    types.set(id, logic || equality || "<=>=".includes(e.op) ? "true/false" : "number");
  }
  return { types, problems, error: null };
}

/* ---------------- print ---------------- */

const LEVEL: Record<string, number> = { or: 1, and: 2, "==": 4, "!=": 4, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6 };
const level = (e: Expr) => (e.kind === "leaf" ? 9 : e.kind === "unary" ? (e.op === "not" ? 3 : 7) : LEVEL[e.op]);

/** Does child `i` of `e` need parentheses to be read back into the same place? */
export function needsParens(e: Expr, i: number): boolean {
  const k = kids(e)[i];
  return e.kind === "unary" ? level(k) < level(e) : level(k) < level(e) || (i === 1 && level(k) === level(e));
}

/** The words printed so far, after visiting `count` nodes. Parentheses exist only in the between form. */
export function printed(tree: Expr, when: When, parens: boolean, count: number): string {
  if (when !== "between") return order(tree, when).slice(0, count).map(label).join(" ");
  let left = count;
  const go = (e: Expr): string => {
    const ks = kids(e);
    const wrap = (i: number) => {
      if (left <= 0) return "";
      const p = parens && needsParens(e, i), s = go(ks[i]);
      return p ? `(${s}${left > 0 || count >= order(tree, when).length ? ")" : ""}` : s;
    };
    const own = () => (left-- > 0 ? label(e) : "");
    if (ks.length === 0) return own();
    if (ks.length === 1) { const o = own(); return `${o}${e.kind === "unary" && e.op === "not" ? " " : ""}${wrap(0)}`; }
    const a = wrap(0), o = own(), b = wrap(1);
    return [a, o, b].filter(Boolean).join(" ");
  };
  return go(tree);
}
export const printAll = (tree: Expr, when: When, parens: boolean) => printed(tree, when, parens, order(tree, when).length);

/** Read the printed text back: is it the same tree, and what does it answer? */
export function readBack(text: string, host: Record<string, Value>): { shape: string; value: Value | null } | null {
  const r = parse(text);
  return r.tree ? { shape: printTop(r.tree), value: evaluate(r.tree, host).value } : null;
}

/* ---------------- presets, goals, state ---------------- */

export const PRESETS = [
  { label: "Grouped", src: '(cpu > 0.9 or mem > 0.9) and env == "prod"' },
  { label: "Hidden mistake", src: "cpu > 0.9 or env > 0.9" },
  { label: "Guarded ratio", src: "requests > 0 and errors / requests > 0.05" },
];

export type Goal = "hand" | "early" | "meaning" | "hidden";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "hand", text: "Evaluate a rule by clicking its nodes, without a refusal." },
  { id: "early", text: "Break it: evaluate with the visit before the children." },
  { id: "meaning", text: "Break it: print Grouped without parentheses and read it back." },
  { id: "hidden", text: "Find a mistake that the check reports and evaluation does not." },
];

export interface State {
  src: string;
  walk: Walk;
  when: When;
  parens: boolean;
  host: HostId;
  /** Ids of the nodes visited so far, in order. */
  visited: number[];
  /** Nodes the reader clicked too early in this run, and what they lacked. */
  refusals: number;
  message: string | null;
  /** Clicks (not machine steps) in this run. */
  clicks: number;
  /** Rules whose evaluation finished without an error, as `${host}|${src}`. */
  quiet: string[];
  /** The last finished evaluation and check, for the closing sentence. */
  lastEval: { visited: number; total: number } | null;
  lastCheck: { visited: number; problems: number } | null;
  goals: Record<Goal, boolean>;
}

export type Action =
  | { type: "preset"; index: number }
  | { type: "edit"; src: string }
  | { type: "walk"; walk: Walk }
  | { type: "when"; when: When }
  | { type: "parens" }
  | { type: "host"; host: HostId }
  | { type: "visit"; id: number }
  | { type: "step" }
  | { type: "run" }
  | { type: "restart" }
  | { type: "reset" };

export const init = (): State => ({
  src: PRESETS[0].src, walk: "evaluate", when: "after", parens: true, host: "staging", visited: [], refusals: 0, message: null, clicks: 0,
  quiet: [], lastEval: null, lastCheck: null, goals: { hand: false, early: false, meaning: false, hidden: false },
});

/** The error this walk has run into, if any: a visit that came too early, or a run-time error. */
export function failure(st: State, tree: Expr): { id: number; message: string } | null {
  if (st.walk === "print") return null;
  return st.walk === "evaluate" ? evalNodes(tree, st.visited, HOSTS[st.host].values).error : checkNodes(tree, st.visited).error;
}

/** The next node for the machine, or null when the walk is over. */
export function nextNode(st: State, tree: Expr): number | null {
  if (failure(st, tree)) return null;
  if (st.walk === "evaluate" && st.when === "after") return nextEval(tree, evalNodes(tree, st.visited, HOSTS[st.host].values).values)?.id ?? null;
  return order(tree, st.when)[st.visited.length]?.id ?? null;
}

const fresh = (st: State, change: Partial<State>): State => ({ ...st, ...change, visited: [], refusals: 0, message: null, clicks: 0 });

/** After a visit: note finished walks and goals. */
function settle(st: State, tree: Expr): State {
  const goals = { ...st.goals };
  const total = order(tree, "before").length;
  const host = HOSTS[st.host].values;
  if (failure(st, tree)) {
    if (st.walk === "evaluate" && st.when === "before") goals.early = true;
    return { ...st, goals };
  }
  if (nextNode(st, tree) !== null) return st;
  if (st.walk === "evaluate") {
    if (st.clicks === st.visited.length && st.refusals === 0) goals.hand = true;
    const key = `${st.host}|${st.src}`;
    return { ...st, goals, lastEval: { visited: st.visited.length, total }, quiet: st.quiet.includes(key) ? st.quiet : [...st.quiet, key] };
  }
  if (st.walk === "check") {
    const problems = checkNodes(tree, st.visited).problems.length;
    if (problems > 0 && evalNodes(tree, evalTrace(tree, host), host).error === null) goals.hidden = true;
    return { ...st, goals, lastCheck: { visited: st.visited.length, problems } };
  }
  if (st.when === "between") {
    const back = readBack(printAll(tree, "between", st.parens), host);
    if (back && back.shape !== printTop(tree)) goals.meaning = true;
  }
  return { ...st, goals };
}

export function step(st: State, a: Action): State {
  const tree = parse(st.src).tree;
  switch (a.type) {
    case "reset": return init();
    case "restart": return fresh(st, {});
    case "preset": return fresh(st, { src: PRESETS[a.index].src });
    case "edit": return fresh(st, { src: a.src });
    case "walk": return fresh(st, { walk: a.walk, when: a.walk === "print" ? "between" : "after" });
    case "when": return fresh(st, { when: a.when });
    case "parens": return fresh(st, { parens: !st.parens });
    case "host": return fresh(st, { host: a.host });
    case "visit": {
      if (!tree || st.walk !== "evaluate" || st.when !== "after" || st.visited.includes(a.id) || nextNode(st, tree) === null) return st;
      const e = order(tree, "before").find((x) => x.id === a.id);
      if (!e) return st;
      const lack = missing(e, evalNodes(tree, st.visited, HOSTS[st.host].values).values);
      if (lack) return { ...st, refusals: st.refusals + 1, message: lack };
      return settle({ ...st, visited: [...st.visited, a.id], clicks: st.clicks + 1, message: null }, tree);
    }
    case "step":
    case "run": {
      if (!tree) return st;
      let s: State = { ...st, message: null };
      for (let n = nextNode(s, tree); n !== null; n = nextNode(s, tree)) {
        s = { ...s, visited: [...s.visited, n] };
        if (a.type === "step") break;
      }
      return s.visited.length === st.visited.length ? st : settle(s, tree);
    }
  }
}
