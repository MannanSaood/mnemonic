// Pipeline playground: an alert rule pushed through every stage from text to answer.
//
// After this, the reader can answer: which stage stops which mistake (a bad character, a broken
// shape, an unknown name or wrong type, a value that only goes wrong at run time), and why does a
// rule checked in stages fail at Save when a one-pass evaluator lets it through?
//
// The reader picks or types a rule and saves it. Each stage shows what it hands on; the first one
// that cannot do its job stops the rule. Next to it, the evaluator the pipeline replaces reads and
// computes in one pass on the same host, and often never reaches the mistake.
//
// Lexer, parser and bytecode compiler are shared with the later lessons' playgrounds. The checker
// and the one-pass evaluator are here. Plain state + a pure step function.
import { lex, type Token } from "../lexing-and-tokens/model.ts";
import { parse, printTop, type Expr, type Value } from "../pratt-parsing/model.ts";
import { compile, runToEnd, type Chunk } from "../bytecode-and-stack-vm/model.ts";

/* ---------------- what the checker knows ---------------- */

export type Type = "number" | "text" | "true/false";
/** Metric names and types. The checker needs this list, and no host. */
export const SCHEMA: Record<string, Type> = {
  cpu: "number", mem: "number", errors: "number", requests: "number", p99: "number", env: "text", region: "text",
};

export type HostId = "calm" | "incident" | "idle";
export const HOSTS: Record<HostId, { label: string; values: Record<string, Value> }> = {
  calm: { label: "Calm host", values: { cpu: 0.41, mem: 0.5, errors: 4, requests: 400, p99: 180, env: "prod", region: "eu" } },
  incident: { label: "Host in trouble", values: { cpu: 0.97, mem: 0.93, errors: 90, requests: 400, p99: 900, env: "prod", region: "eu" } },
  idle: { label: "Host with no traffic", values: { cpu: 0.03, mem: 0.2, errors: 0, requests: 0, p99: 0, env: "prod", region: "eu" } },
};

/* ---------------- stage 3: check names and types ---------------- */

export interface Problem { message: string; start: number; end: number }
export type Checked = { type: Type; problem: null } | { type: null; problem: Problem };

const span = (e: Expr): [number, number] =>
  e.kind === "leaf" ? [e.tok.start, e.tok.end] : e.kind === "unary" ? span(e.x) : [span(e.left)[0], span(e.right)[1]];
const at = (e: Expr): string => { let n = e; while (n.kind !== "leaf") n = n.kind === "unary" ? n.x : n.left; return `${n.tok.line}:${n.tok.col}`; };

/** The type of every node, bottom-up. Stops at the first problem. */
export function check(e: Expr): Checked {
  const bad = (n: Expr, message: string): Checked => ({ type: null, problem: { message: `${at(n)}: ${message}`, start: span(n)[0], end: span(n)[1] } });
  const ok = (type: Type): Checked => ({ type, problem: null });
  if (e.kind === "leaf") {
    if (e.tok.kind === "number") return ok("number");
    if (e.tok.kind === "string") return ok("text");
    if (e.tok.kind === "keyword") return ok("true/false");
    const t = Object.hasOwn(SCHEMA, e.tok.text) ? SCHEMA[e.tok.text] : null;
    return t ? ok(t) : bad(e, `unknown metric ${e.tok.text}`);
  }
  if (e.kind === "unary") {
    const x = check(e.x);
    if (x.problem) return x;
    const want: Type = e.op === "not" ? "true/false" : "number";
    return x.type === want ? x : bad(e.x, `${e.op} needs ${want}, got ${x.type}`);
  }
  const l = check(e.left);
  if (l.problem) return l;
  const r = check(e.right);
  if (r.problem) return r;
  if (e.op === "==" || e.op === "!=") return l.type === r.type ? ok("true/false") : bad(e, `${e.op} compares ${l.type} with ${r.type}`);
  const want: Type = e.op === "and" || e.op === "or" ? "true/false" : "number";
  if (l.type !== want) return bad(e.left, `${e.op} needs ${want}, got ${l.type}`);
  if (r.type !== want) return bad(e.right, `${e.op} needs ${want}, got ${r.type}`);
  return ok("+-*/".includes(e.op) ? "number" : "true/false");
}

/* ---------------- the pipeline ---------------- */

export type StageId = "lex" | "parse" | "check" | "lower" | "run";
export const STAGES: { id: StageId; title: string; takes: string; hands: string; when: "save" | "run" }[] = [
  { id: "lex", title: "Lexer", takes: "characters", hands: "tokens", when: "save" },
  { id: "parse", title: "Parser", takes: "tokens", hands: "a tree", when: "save" },
  { id: "check", title: "Checker", takes: "a tree", hands: "a tree with known types", when: "save" },
  { id: "lower", title: "Lowering", takes: "a checked tree", hands: "instructions", when: "save" },
  { id: "run", title: "Run", takes: "instructions and a host", hands: "an answer", when: "run" },
];

export interface Pipeline {
  tokens: Token[];
  tree: Expr | null;
  type: Type | null;
  chunk: Chunk | null;
  /** Answer on the chosen host, when the rule got that far. */
  value: Value | null;
  stoppedAt: StageId | null;
  error: string | null;
}

export function runPipeline(src: string, host: Record<string, Value>): Pipeline {
  const p: Pipeline = { tokens: [], tree: null, type: null, chunk: null, value: null, stoppedAt: null, error: null };
  const lexed = lex(src);
  p.tokens = lexed.tokens.filter((t) => t.kind !== "eof");
  const bad = lexed.errors[0];
  if (bad) return { ...p, stoppedAt: "lex", error: `${bad.line}:${bad.col}: ${bad.message}` };
  const parsed = parse(src);
  if (!parsed.tree) return { ...p, stoppedAt: "parse", error: parsed.error };
  p.tree = parsed.tree;
  const c = check(parsed.tree);
  if (c.problem) return { ...p, stoppedAt: "check", error: c.problem.message };
  if (c.type !== "true/false") return { ...p, stoppedAt: "check", error: `${at(parsed.tree)}: a rule must be true/false, got ${c.type}` };
  p.type = c.type;
  p.chunk = compile(parsed.tree);
  const vm = runToEnd(p.chunk, p.chunk.slots.map((s) => host[s]));
  if (vm.error) return { ...p, stoppedAt: "run", error: vm.error };
  return { ...p, value: vm.result };
}

/** True when the rule compares a 0-to-1 metric with a number above 1: legal, and never what was meant. */
export function wrongUnit(e: Expr | null): boolean {
  if (!e || e.kind === "leaf") return false;
  if (e.kind === "unary") return wrongUnit(e.x);
  const ratio = (n: Expr) => n.kind === "leaf" && (n.tok.text === "cpu" || n.tok.text === "mem");
  const big = (n: Expr) => n.kind === "leaf" && n.tok.kind === "number" && Number(n.tok.text) > 1;
  if (["<", "<=", ">", ">=", "==", "!="].includes(e.op) && ((ratio(e.left) && big(e.right)) || (big(e.left) && ratio(e.right)))) return true;
  return wrongUnit(e.left) || wrongUnit(e.right);
}

/* ---------------- the design it replaces: read and compute in one pass ---------------- */

export interface OnePass { value: Value | null; error: string | null; /** Tokens it looked at before answering. */ read: number; total: number }

/** Evaluates while reading. After a false `and` or a true `or` it skips ahead without looking. */
export function onePass(src: string, host: Record<string, Value>): OnePass {
  const toks = lex(src).tokens;
  const total = toks.length - 1;
  let pos = 0, read = 0;
  const take = (): Token => {
    const t = toks[pos];
    if (t.kind !== "eof") { pos++; read++; }
    if (t.kind === "error") throw new Error(`${t.message}`);
    return t;
  };
  const is = (...w: string[]) => (toks[pos].kind === "op" || toks[pos].kind === "keyword") && w.includes(toks[pos].text);
  const num = (op: string, v: Value) => { if (typeof v !== "number") throw new Error(`${op} needs numbers, got ${JSON.stringify(v)}`); return v; };
  const bool = (op: string, v: Value) => { if (typeof v !== "boolean") throw new Error(`${op} needs true/false, got ${JSON.stringify(v)}`); return v; };
  /** Jump over tokens, unread, until one of `stops` at this nesting level. */
  const skipTo = (...stops: string[]) => {
    for (let d = 0; toks[pos].kind !== "eof"; pos++) {
      if (d === 0 && (is(...stops) || is(")"))) return;
      if (is("(")) d++;
      if (is(")")) d--;
    }
  };
  const or = (): Value => {
    let v = and();
    while (is("or")) { take(); if (bool("or", v)) { skipTo(); return true; } v = bool("or", and()); }
    return v;
  };
  const and = (): Value => {
    let v = not();
    while (is("and")) { take(); if (!bool("and", v)) { skipTo("or"); return false; } v = bool("and", not()); }
    return v;
  };
  const not = (): Value => { if (is("not")) { take(); return !bool("not", not()); } return cmp(); };
  const cmp = (): Value => {
    let a = sum();
    while (is("<", "<=", ">", ">=", "==", "!=")) {
      const op = take().text, b = sum();
      a = op === "==" ? a === b : op === "!=" ? a !== b
        : op === "<" ? num(op, a) < num(op, b) : op === "<=" ? num(op, a) <= num(op, b) : op === ">" ? num(op, a) > num(op, b) : num(op, a) >= num(op, b);
    }
    return a;
  };
  const sum = (): Value => { let a = prod(); while (is("+", "-")) { const op = take().text, b = num(op, prod()); a = op === "+" ? num(op, a) + b : num(op, a) - b; } return a; };
  const prod = (): Value => {
    let a = atom();
    while (is("*", "/")) { const op = take().text, b = num(op, atom()); if (op === "/" && b === 0) throw new Error("division by zero"); a = op === "*" ? num(op, a) * b : num(op, a) / b; }
    return a;
  };
  const atom = (): Value => {
    if (is("-")) { take(); return -num("-", atom()); }
    if (is("(")) { take(); const v = or(); if (!is(")")) throw new Error("expected )"); take(); return v; }
    const t = take();
    if (t.kind === "number") return Number(t.text);
    if (t.kind === "string") return t.text.slice(1, -1);
    if (t.text === "true" || t.text === "false") return t.text === "true";
    if (t.kind !== "ident") throw new Error(t.kind === "eof" ? "the rule ends too early" : `did not expect ${t.text}`);
    if (!Object.hasOwn(host, t.text)) throw new Error(`unknown metric ${t.text}`);
    return host[t.text];
  };
  try {
    const value = or();
    if (toks[pos].kind !== "eof") throw new Error(`did not expect ${toks[pos].text}`);
    return { value, error: null, read, total };
  } catch (e) { return { value: null, error: (e as Error).message, read, total }; }
}

/* ---------------- presets, goals, state ---------------- */

export const PRESETS: { label: string; src: string }[] = [
  { label: "Typo in a name", src: "cpu > 0.9 and memm > 0.8" },
  { label: "Stray character", src: "cpu > 0.9 and p99 @ 300" },
  { label: "Missing value", src: "cpu > 0.9 and mem >" },
  { label: "Text as a number", src: "cpu > 0.9 and env > 0.8" },
  { label: "Divide by traffic", src: "errors / requests > 0.05" },
  { label: "Wrong unit", src: "cpu > 95" },
];

export type Outcome = "lex" | "parse" | "check" | "run" | "none";
export const GOALS: { id: Outcome; text: string }[] = [
  { id: "lex", text: "Get a rule stopped by the lexer." },
  { id: "parse", text: "Get a rule stopped by the parser." },
  { id: "check", text: "Get a rule stopped by the checker." },
  { id: "run", text: "Save a rule that passes every check and still fails on one host." },
  { id: "none", text: "Find a mistake that no stage stops." },
];

export interface State {
  src: string;
  host: HostId;
  /** The rule last saved: the stages show this one. */
  saved: string | null;
  /** Every distinct rule saved, with the stage that stopped it at Save (null = accepted). */
  tried: Record<string, StageId | null>;
  /** Rules whose mistake the one-pass evaluator did not report on the host in use at the time. */
  hidden: string[];
  goals: Record<Outcome, boolean>;
}

export type Action =
  | { type: "preset"; index: number }
  | { type: "edit"; src: string }
  | { type: "host"; host: HostId }
  | { type: "save" }
  | { type: "reset" };

export function init(): State {
  return { src: PRESETS[0].src, host: "calm", saved: null, tried: {}, hidden: [], goals: { lex: false, parse: false, check: false, run: false, none: false } };
}

function record(st: State): State {
  if (st.saved === null) return st;
  const host = HOSTS[st.host].values;
  const p = runPipeline(st.saved, host);
  const goals = { ...st.goals };
  if (p.stoppedAt && p.stoppedAt !== "lower") goals[p.stoppedAt] = true;
  if (!p.stoppedAt && wrongUnit(p.tree)) goals.none = true;
  const atSave = p.stoppedAt === "run" ? null : p.stoppedAt;
  const missed = atSave !== null && onePass(st.saved, host).error === null;
  const hidden = missed && !st.hidden.includes(st.saved) ? [...st.hidden, st.saved] : st.hidden;
  return { ...st, goals, hidden, tried: { ...st.tried, [st.saved]: atSave } };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "preset": return { ...st, src: PRESETS[a.index].src, saved: null };
    case "edit": return { ...st, src: a.src, saved: null };
    case "host": return record({ ...st, host: a.host });
    case "save": return st.src.trim() ? record({ ...st, saved: st.src }) : st;
  }
}

/** One line per stage: what it handed on, for a rule that got past it. */
export function handedOn(p: Pipeline, id: StageId): string {
  switch (id) {
    case "lex": return p.tokens.map((t) => t.text).join("  ·  ");
    case "parse": return p.tree ? printTop(p.tree) : "";
    case "check": return "every name is a metric, every operator gets the type it needs";
    case "lower": return p.chunk ? p.chunk.code.map((i) => i.op.replace("_OR_POP", "") + (i.op === "CONST" ? ` ${JSON.stringify(p.chunk!.consts[i.arg!])}` : i.op === "LOAD" ? ` ${p.chunk!.slots[i.arg!]}` : i.arg !== null ? ` ${i.arg}` : "")).join("\n") : "";
    case "run": return p.value === true ? "true: page on-call" : "false: stay quiet";
  }
}
