// Regex playground: a request validator whose regular expression hangs on one crafted value.
//
// After this, the reader can answer: why does a backtracking regex engine take exponential
// time on a crafted input, while running the same pattern as an automaton (Thompson's NFA,
// a set of active states) costs at most (states x characters) steps?
//
// The reader picks or types a pattern and an attack input (start + a unit repeated n times +
// end), predicts how the backtracker's step count grows, then runs both engines on the same
// input. The grid of (pattern state, input position) shows the reason: the NFA visits each
// cell at most once, the backtracker visits the same cells again and again. Lengthening n
// shows the growth: doubling per character for an ambiguous pattern, flat-ish for the NFA.
//
// Regex subset (validator style, always a full match): literals, `.`, concatenation, `|`,
// `*`, `+`, `?`, groups `( )`, and the escapes \w \d \s \n \t plus escaped punctuation.
// A leading ^ and trailing $ are accepted and ignored, since the whole value must match.
// Plain state + pure functions, so it can be tested without a browser.

/* ---------------- parsing ---------------- */

export type Ast =
  | { t: "char"; label: string; test: (c: string) => boolean; at: number }
  | { t: "empty" }
  | { t: "cat"; a: Ast; b: Ast }
  | { t: "alt"; a: Ast; b: Ast }
  | { t: "star" | "plus" | "quest"; e: Ast };

export type Parsed = { ok: true; ast: Ast; anchors: boolean } | { ok: false; error: string; at: number };

const isWord = (c: string) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_";
const isDigit = (c: string) => c >= "0" && c <= "9";
const isSpace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v";

class ParseError extends Error {
  at: number;
  constructor(msg: string, at: number) { super(msg); this.at = at; }
}

export function parse(src: string): Parsed {
  let s = src;
  let offset = 0;
  let anchors = false;
  if (s.startsWith("^")) { s = s.slice(1); offset = 1; anchors = true; }
  if (s.endsWith("$") && !s.endsWith("\\$")) { s = s.slice(0, -1); anchors = true; }
  let pos = 0;
  const peek = () => s[pos] ?? "";

  const alt = (): Ast => {
    let left = cat();
    while (peek() === "|") { pos++; left = { t: "alt", a: left, b: cat() }; }
    return left;
  };
  const cat = (): Ast => {
    let left: Ast | null = null;
    while (pos < s.length && peek() !== "|" && peek() !== ")") {
      const r = repeat();
      left = left ? { t: "cat", a: left, b: r } : r;
    }
    return left ?? { t: "empty" };
  };
  const repeat = (): Ast => {
    let e = atom();
    for (;;) {
      const c = peek();
      if (c === "*") e = { t: "star", e };
      else if (c === "+") e = { t: "plus", e };
      else if (c === "?") e = { t: "quest", e };
      else return e;
      pos++;
    }
  };
  const atom = (): Ast => {
    const at = pos + offset;
    const c = s[pos++];
    if (c === "(") {
      const inner = alt();
      if (peek() !== ")") throw new ParseError("missing ) to close this group", at);
      pos++;
      return inner;
    }
    if (c === ")") throw new ParseError("unmatched )", at);
    if (c === "*" || c === "+" || c === "?") throw new ParseError(`${c} needs something before it to repeat`, at);
    if (c === "[" || c === "]" || c === "{" || c === "}") throw new ParseError(`${c} is not in this playground's subset; use \\w, \\d, \\s or (a|b)`, at);
    if (c === "^" || c === "$") throw new ParseError(`${c} only works at the very start or end here`, at);
    if (c === ".") return { t: "char", label: ".", test: (x) => x !== "\n", at };
    if (c === "\\") {
      const e = s[pos++];
      if (e === undefined) throw new ParseError("\\ at the end of the pattern escapes nothing", at);
      if (e === "w") return { t: "char", label: "\\w", test: isWord, at };
      if (e === "d") return { t: "char", label: "\\d", test: isDigit, at };
      if (e === "s") return { t: "char", label: "\\s", test: isSpace, at };
      if (e === "n") return { t: "char", label: "\\n", test: (x) => x === "\n", at };
      if (e === "t") return { t: "char", label: "\\t", test: (x) => x === "\t", at };
      if (/[A-Za-z0-9]/.test(e)) throw new ParseError(`\\${e} is not in this playground's subset`, at);
      return { t: "char", label: "\\" + e, test: (x) => x === e, at };
    }
    return { t: "char", label: c, test: (x) => x === c, at };
  };

  try {
    const ast = alt();
    if (pos < s.length) throw new ParseError("unmatched )", pos + offset);
    return { ok: true, ast, anchors };
  } catch (e) {
    if (e instanceof ParseError) return { ok: false, error: e.message, at: e.at };
    throw e;
  }
}

/* ---------------- Thompson's construction ---------------- */

export type NState =
  | { kind: "char"; label: string; test: (c: string) => boolean; out: number; at: number }
  | { kind: "split"; out: number; out1: number }
  | { kind: "eps"; out: number }
  | { kind: "match" };

export interface Nfa { states: NState[]; start: number; match: number }

type Hole = { s: number; f: "out" | "out1" };
type Frag = { start: number; holes: Hole[] };

/** Regex -> NFA, one small fragment per operator, glued by patching dangling arrows. */
export function compile(ast: Ast): Nfa {
  const states: NState[] = [];
  const add = (st: NState) => states.push(st) - 1;
  const patch = (holes: Hole[], to: number) => {
    for (const h of holes) (states[h.s] as { out: number; out1: number })[h.f] = to;
  };
  const build = (a: Ast): Frag => {
    switch (a.t) {
      case "char": { const s = add({ kind: "char", label: a.label, test: a.test, out: -1, at: a.at }); return { start: s, holes: [{ s, f: "out" }] }; }
      case "empty": { const s = add({ kind: "eps", out: -1 }); return { start: s, holes: [{ s, f: "out" }] }; }
      case "cat": { const x = build(a.a); const y = build(a.b); patch(x.holes, y.start); return { start: x.start, holes: y.holes }; }
      case "alt": { const x = build(a.a); const y = build(a.b); const s = add({ kind: "split", out: x.start, out1: y.start }); return { start: s, holes: [...x.holes, ...y.holes] }; }
      case "star": { const x = build(a.e); const s = add({ kind: "split", out: x.start, out1: -1 }); patch(x.holes, s); return { start: s, holes: [{ s, f: "out1" }] }; }
      case "plus": { const x = build(a.e); const s = add({ kind: "split", out: x.start, out1: -1 }); patch(x.holes, s); return { start: x.start, holes: [{ s, f: "out1" }] }; }
      case "quest": { const x = build(a.e); const s = add({ kind: "split", out: x.start, out1: -1 }); return { start: s, holes: [...x.holes, { s, f: "out1" }] }; }
    }
  };
  const f = build(ast);
  const match = add({ kind: "match" });
  patch(f.holes, match);
  return { states, start: f.start, match };
}

/** The states shown in the grid: character tests in pattern order, then the match state. */
export function shownStates(nfa: Nfa): number[] {
  const chars = nfa.states.map((s, i) => [s, i] as const).filter(([s]) => s.kind === "char")
    .sort((x, y) => (x[0] as { at: number }).at - (y[0] as { at: number }).at || x[1] - y[1]).map(([, i]) => i);
  return [...chars, nfa.match];
}

export interface Run {
  matched: boolean;
  steps: number;
  /** The backtracker stopped at its step budget without an answer. */
  capped: boolean;
  /** visits[state][pos]: how often the engine stood on this state at this input position. */
  visits: number[][];
}

/* ---------------- engine 1: backtracking (Perl, PCRE, Java, JavaScript, Python re) ---------------- */

export const BUDGET = 250_000;

class OutOfBudget extends Error {}

/**
 * Depth-first search over the same NFA: at every split take the preferred arrow, and if the rest
 * of the match fails, come back and try the other one. One step = standing on one state at one
 * position. Like real backtrackers it never loops forever on an empty repetition: a split that is
 * reached again at the same position on the same path is a dead end.
 */
export function backtrack(nfa: Nfa, text: string, budget = BUDGET, track = true): Run {
  const n = text.length;
  const visits = track ? nfa.states.map(() => new Array<number>(n + 1).fill(0)) : [];
  const onPath = new Array<number>(nfa.states.length).fill(-1);
  let steps = 0;
  const go = (s: number, i: number): boolean => {
    if (++steps > budget) throw new OutOfBudget();
    if (track) visits[s][i]++;
    const st = nfa.states[s];
    switch (st.kind) {
      case "match": return i === n;
      case "char": return i < n && st.test(text[i]) && go(st.out, i + 1);
      case "eps": return go(st.out, i);
      case "split": {
        if (onPath[s] === i) return false;
        const saved = onPath[s];
        onPath[s] = i;
        const r = go(st.out, i) || go(st.out1, i);
        onPath[s] = saved;
        return r;
      }
    }
  };
  try {
    const matched = go(nfa.start, 0);
    return { matched, steps, capped: false, visits };
  } catch (e) {
    if (e instanceof OutOfBudget) return { matched: false, steps: budget, capped: true, visits };
    throw e;
  }
}

/* ---------------- engine 2: Thompson NFA simulation (Go regexp, RE2, Rust regex) ---------------- */

/**
 * Read the input once. Keep the set of states the machine could be in; for each character, move
 * every state that accepts it, then follow the empty (split) arrows. A state already in the set is
 * not added twice, so each position costs at most a couple of steps per state.
 */
export function simulate(nfa: Nfa, text: string): Run & { active: number[][] } {
  const n = text.length;
  const visits = nfa.states.map(() => new Array<number>(n + 1).fill(0));
  const active: number[][] = [];
  let steps = 0;
  const addState = (list: number[], seen: Set<number>, s: number, i: number) => {
    steps++;
    if (seen.has(s)) return;
    seen.add(s);
    visits[s][i]++;
    const st = nfa.states[s];
    if (st.kind === "split") { addState(list, seen, st.out, i); addState(list, seen, st.out1, i); }
    else if (st.kind === "eps") addState(list, seen, st.out, i);
    else list.push(s);
  };
  let clist: number[] = [];
  addState(clist, new Set(), nfa.start, 0);
  active.push(clist);
  for (let i = 0; i < n; i++) {
    if (clist.length === 0) { active.push([]); continue; } // no thread left: nothing can match
    const nlist: number[] = [];
    const seen = new Set<number>();
    for (const s of clist) {
      const st = nfa.states[s];
      if (st.kind === "char" && st.test(text[i])) addState(nlist, seen, st.out, i + 1);
    }
    clist = nlist;
    active.push(clist);
  }
  return { matched: clist.includes(nfa.match), steps, capped: false, visits, active };
}

/* ---------------- growth over attack length ---------------- */

export interface Attack { start: string; unit: string; end: string }
export const attackText = (a: Attack, n: number) => a.start + a.unit.repeat(n) + a.end;

/** capped: the backtracker hit its budget at this length, or (skipped) was not run because an earlier length did. */
export interface Point { n: number; bt: number; nfa: number; capped: boolean; skipped: boolean }

/** Steps for both engines at every attack length 1..n. After the first capped run (or once the chart has used eight budgets), later lengths are not run and count as capped. */
export function growth(nfa: Nfa, a: Attack, n: number, budget = BUDGET): Point[] {
  const pts: Point[] = [];
  let capped = false;
  let spent = 0;
  for (let k = 1; k <= n; k++) {
    const text = attackText(a, k);
    const sim = simulate(nfa, text).steps;
    if (capped) { pts.push({ n: k, bt: budget, nfa: sim, capped: true, skipped: true }); continue; }
    const b = backtrack(nfa, text, budget, false);
    spent += b.steps;
    // Stop at the first capped length, or once the whole chart has cost eight budgets.
    capped = b.capped || spent > 8 * budget;
    pts.push({ n: k, bt: b.steps, nfa: sim, capped: b.capped, skipped: false });
  }
  return pts;
}

/** Estimate the backtracker's steps at a capped length from the growth rate of the last uncapped lengths. */
export function estimate(pts: Point[], n: number): number | null {
  const ok = pts.filter((p) => !p.capped);
  if (ok.length < 3) return null;
  const [a, b] = ok.slice(-2);
  const ratio = b.bt / a.bt;
  if (ratio < 1.5) return null; // only extrapolate clearly exponential growth
  return b.bt * Math.pow(ratio, n - b.n);
}

/* ---------------- presets ---------------- */

export interface Preset { id: string; label: string; pattern: string; attack: Attack; note: string }
export const PRESETS: Preset[] = [
  { id: "name", label: "Display name", pattern: "^(\\w+\\s?)+$", attack: { start: "", unit: "a", end: "!" },
    note: "Words separated by single spaces. A crafted name of letters and one bad character at the end." },
  { id: "fixed", label: "Display name, rewritten", pattern: "^\\w+(\\s\\w+)*\\s?$", attack: { start: "", unit: "a", end: "!" },
    note: "The same set of valid names, but each character can only be matched one way." },
  { id: "email", label: "Email", pattern: "^(\\w+\\.?)+@\\w+(\\.\\w+)+$", attack: { start: "", unit: "a", end: "!" },
    note: "A sign-up form's email check. The attack has no @ at all." },
  { id: "kv", label: "Log field", pattern: "^.*.*=.*$", attack: { start: "", unit: "x", end: "" },
    note: "A log filter for key=value lines. The attack is a long line without =." },
];

/* ---------------- state and step ---------------- */

export interface Ran { pattern: string; text: string; n: number; bt: number; nfa: number; capped: boolean }

export interface State {
  preset: string; // a preset id, or "custom"
  pattern: string;
  attack: Attack;
  n: number;
  /** Input position highlighted in the NFA view. */
  cursor: number;
  /** Runs the reader has made, oldest first. */
  runs: Ran[];
}

export const N_MIN = 1;
export const N_MAX = 40;

export type Action =
  | { type: "preset"; id: string }
  | { type: "pattern"; pattern: string }
  | { type: "attack"; part: keyof Attack; value: string }
  | { type: "length"; n: number }
  | { type: "run" }
  | { type: "cursor"; to: number }
  | { type: "reset" };

export function init(): State {
  const p = PRESETS[0];
  return { preset: p.id, pattern: p.pattern, attack: { ...p.attack }, n: 10, cursor: 0, runs: [] };
}

/** Run both engines on the current pattern and input. Null if the pattern does not parse. */
export function runBoth(pattern: string, text: string, budget = BUDGET) {
  const p = parse(pattern);
  if (!p.ok) return null;
  const nfa = compile(p.ast);
  return { nfa, bt: backtrack(nfa, text, budget), sim: simulate(nfa, text) };
}

const textOf = (st: State) => attackText(st.attack, st.n);

function record(st: State): State {
  const r = runBoth(st.pattern, textOf(st));
  if (!r) return st;
  const run: Ran = { pattern: st.pattern, text: textOf(st), n: st.n, bt: r.bt.steps, nfa: r.sim.steps, capped: r.bt.capped };
  const last = st.runs[st.runs.length - 1];
  if (last && last.pattern === run.pattern && last.text === run.text) return st;
  return { ...st, runs: [...st.runs, run].slice(-40) };
}

const hasRun = (st: State) => st.runs.length > 0;

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "preset": {
      const p = PRESETS.find((x) => x.id === a.id);
      if (!p) return st;
      const next = { ...st, preset: p.id, pattern: p.pattern, attack: { ...p.attack }, cursor: 0 };
      return hasRun(st) ? record(next) : next;
    }
    case "pattern":
      return { ...st, preset: "custom", pattern: a.pattern, cursor: 0 };
    case "attack": {
      const next = { ...st, attack: { ...st.attack, [a.part]: a.value }, cursor: 0 };
      return next;
    }
    case "length": {
      const n = Math.max(N_MIN, Math.min(N_MAX, Math.round(a.n)));
      const next = { ...st, n, cursor: Math.min(st.cursor, attackText(st.attack, n).length) };
      return hasRun(st) ? record(next) : next;
    }
    case "run":
      return record(st);
    case "cursor":
      return { ...st, cursor: Math.max(0, Math.min(textOf(st).length, a.to)) };
  }
}

/** The reader's two runs of one pattern that are furthest apart in length, for the closing sentence. */
export function spread(runs: Ran[], pattern: string): { from: Ran; to: Ran } | null {
  const mine = runs.filter((r) => r.pattern === pattern);
  if (mine.length < 2) return null;
  const from = mine.reduce((m, r) => (r.text.length < m.text.length ? r : m));
  const to = mine.reduce((m, r) => (r.text.length > m.text.length ? r : m));
  return from.text.length === to.text.length ? null : { from, to };
}
