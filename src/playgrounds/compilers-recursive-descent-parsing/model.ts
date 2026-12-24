// Recursive-descent playground: a routing rule parsed by five functions, one per grammar rule.
//
// After this, the reader can answer: why does the call stack at any moment equal the unfinished
// path of the parse tree, and why does a rule that starts with itself (cond = cond "and" test)
// never read a token?
//
// The reader clicks a token to run the parser up to it, or steps one event at a time. Every call
// opens a node, every return closes it, so the open calls and the open nodes are always the same
// list. They nest the rule deeper and watch the stack grow, delete a } and see which open call
// complains, and switch cond to its left-recursive form and watch calls pile up on one token.
//
// Plain state + a pure step function, so it can be tested without a browser.

/* ---------------- tokens ---------------- */

export type Kind = "word" | "number" | "text" | "op" | "bad" | "eof";
export interface Token { kind: Kind; text: string; line: number; col: number }

export function lex(src: string): Token[] {
  const out: Token[] = [];
  const re = /\s+|"[^"\n]*"|\d+(?:\.\d+)?|[A-Za-z_]\w*|[<>=!]=|[<>{}]|[\s\S]/g;
  let line = 1, lineStart = 0;
  for (const m of src.matchAll(re)) {
    const text = m[0], at = m.index, c = text[0];
    if (/\s/.test(c)) {
      for (let i = 0; i < text.length; i++) if (text[i] === "\n") { line++; lineStart = at + i + 1; }
      continue;
    }
    const kind: Kind = c === '"' && text.length > 1 ? "text" : /\d/.test(c) ? "number" : /[A-Za-z_]/.test(c) ? "word" : /^([<>{}]|[<>=!]=)$/.test(text) ? "op" : "bad";
    out.push({ kind, text, line, col: at - lineStart + 1 });
  }
  out.push({ kind: "eof", text: "", line, col: src.length - lineStart + 1 });
  return out;
}

/* ---------------- grammar ---------------- */

export type Fn = "rule" | "block" | "step" | "cond" | "test";
export const GRAMMAR: { fn: Fn; body: string }[] = [
  { fn: "rule", body: '"when" cond block' },
  { fn: "block", body: '"{" { step } "}"' },
  { fn: "step", body: '( "page" | "notify" ) text | "if" cond block [ "else" block ]' },
  { fn: "cond", body: 'test { "and" test }' },
  { fn: "test", body: "name comparison value" },
];
export const LEFT_RECURSIVE = 'cond "and" test | test';

/* ---------------- the parser, with a trace ---------------- */

/** A node is one call. Its children are the calls it made and the tokens it took. */
export interface Node { id: number; fn: Fn; at: number; kids: (Node | number)[] }

export type Event =
  | { type: "call"; id: number; fn: Fn; at: number }
  | { type: "take"; at: number }
  | { type: "return"; id: number; fn: Fn; at: number }
  | { type: "error"; message: string; at: number }
  | { type: "overflow"; at: number };

export interface Parse { tokens: Token[]; root: Node | null; events: Event[]; error: string | null; overflow: boolean }

/** The playground's call limit. Real limits are larger; the outcome is the same. */
export const CALL_LIMIT = 60;
class Stop extends Error {}

export function parse(src: string, leftRecursive = false): Parse {
  const tokens = lex(src);
  const events: Event[] = [];
  const stack: Node[] = [];
  let pos = 0, id = 0, root: Node | null = null;
  const peek = () => tokens[pos];
  const where = (t: Token) => `${t.line}:${t.col}`;
  const got = (t: Token) => (t.kind === "eof" ? "the end of the rule" : t.text);
  const fail = (message: string): never => { events.push({ type: "error", message, at: pos }); throw new Stop(message); };
  const take = () => { stack[stack.length - 1].kids.push(pos); events.push({ type: "take", at: pos }); pos++; };
  const isWord = (w: string) => peek().kind === "word" && peek().text === w;
  const expect = (text: string) => { if (peek().text !== text || peek().kind === "text") fail(`${where(peek())}: expected ${text}, got ${got(peek())}`); take(); };

  const call = (fn: Fn, body: () => void) => {
    if (stack.length >= CALL_LIMIT) { events.push({ type: "overflow", at: pos }); throw new Stop("overflow"); }
    const node: Node = { id: ++id, fn, at: pos, kids: [] };
    if (stack.length) stack[stack.length - 1].kids.push(node); else root = node;
    stack.push(node);
    events.push({ type: "call", id: node.id, fn, at: pos });
    body();
    stack.pop();
    events.push({ type: "return", id: node.id, fn, at: pos });
  };

  const rule = () => call("rule", () => { expect("when"); cond(); block(); });
  const block = () => call("block", () => {
    const open = peek();
    expect("{");
    while (peek().text !== "}") {
      if (peek().kind === "eof") fail(`${where(open)}: the { opened here is never closed`);
      step();
    }
    expect("}");
  });
  const step = () => call("step", () => {
    if (isWord("page") || isWord("notify")) {
      take();
      if (peek().kind !== "text") fail(`${where(peek())}: expected a quoted name, got ${got(peek())}`);
      take();
    } else if (isWord("if")) {
      take(); cond(); block();
      if (isWord("else")) { take(); block(); }
    } else fail(`${where(peek())}: expected page, notify or if, got ${got(peek())}`);
  });
  const cond = () => call("cond", () => {
    if (leftRecursive) { cond(); expect("and"); test(); return; } // calls itself before taking anything
    test();
    while (isWord("and")) { take(); test(); }
  });
  const KEYWORDS = ["when", "if", "else", "and", "page", "notify"];
  const test = () => call("test", () => {
    if (peek().kind !== "word" || KEYWORDS.includes(peek().text)) fail(`${where(peek())}: expected a metric name, got ${got(peek())}`);
    take();
    if (!["<", "<=", ">", ">=", "==", "!="].includes(peek().text)) fail(`${where(peek())}: expected a comparison, got ${got(peek())}`);
    take();
    if (peek().kind !== "number" && peek().kind !== "text") fail(`${where(peek())}: expected a value, got ${got(peek())}`);
    take();
  });

  try {
    rule();
    if (peek().kind !== "eof") fail(`${where(peek())}: expected the end of the rule, got ${got(peek())}`);
    return { tokens, root, events, error: null, overflow: false };
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    const overflow = e.message === "overflow";
    return { tokens, root, events, error: overflow ? null : e.message, overflow };
  }
}

/* ---------------- reading the trace ---------------- */

/** The calls still open after `shown` events, outermost first. */
export function openCalls(events: Event[], shown: number): { id: number; fn: Fn; at: number }[] {
  const s: { id: number; fn: Fn; at: number }[] = [];
  for (const e of events.slice(0, shown)) {
    if (e.type === "call") s.push({ id: e.id, fn: e.fn, at: e.at });
    else if (e.type === "return") s.pop();
  }
  return s;
}

/** The open path of the tree: from the root, follow the last child that has not returned. Read from the tree, not from the stack. */
export function openPath(p: Parse, shown: number): number[] {
  const started = new Set<number>(), closed = new Set<number>();
  for (const e of p.events.slice(0, shown)) { if (e.type === "call") started.add(e.id); if (e.type === "return") closed.add(e.id); }
  const path: number[] = [];
  let n: Node | undefined = p.root ?? undefined;
  while (n && started.has(n.id) && !closed.has(n.id)) {
    path.push(n.id);
    n = n.kids.filter((k): k is Node => typeof k !== "number" && started.has(k.id)).at(-1);
  }
  return path;
}

/** Index of the next token to read after `shown` events. */
export const cursor = (events: Event[], shown: number): number => {
  if (shown === 0) return 0;
  const e = events[shown - 1];
  return e.type === "take" ? e.at + 1 : e.at;
};

export const deepest = (events: Event[]): number => {
  let d = 0, max = 0;
  for (const e of events) { if (e.type === "call") max = Math.max(max, ++d); if (e.type === "return") d--; }
  return max;
};

export function explain(e: Event, p: Parse): string {
  const t = p.tokens[e.at];
  const text = t.kind === "eof" ? "the end of the rule" : t.text;
  switch (e.type) {
    case "call": return `Call ${e.fn}(). It opens a ${e.fn} node. The next token is ${text}.`;
    case "take": return `Take ${text}. It becomes a leaf of the innermost open node.`;
    case "return": return `${e.fn}() has everything its rule asks for. It returns, and its node is complete.`;
    case "error": return `${e.message}.`;
    case "overflow": return `${CALL_LIMIT} calls are open and the next token is still ${text}. cond() calls cond() before it takes anything, so nothing ever changes. A real parser ends with a stack overflow.`;
  }
}

/* ---------------- presets, goals, state ---------------- */

export const PRESETS = [
  { label: "Flat", src: 'when cpu > 0.9 { page "oncall" notify "ops" }' },
  { label: "Nested", src: 'when cpu > 0.9 { if env == "prod" { page "oncall" } else { notify "ops" } }' },
  { label: "Two tests", src: 'when cpu > 0.9 and mem > 0.8 and env == "prod" { page "oncall" }' },
];

export type Goal = "deep" | "unclosed" | "loop";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "deep", text: "Nest the rule until 9 calls are open at once." },
  { id: "unclosed", text: "Break it: delete a } and find out which open call notices." },
  { id: "loop", text: "Break it: make cond left-recursive and run the parser." },
];

export interface State {
  src: string;
  leftRecursive: boolean;
  shown: number;
  /** Most calls the reader has had open at once, ignoring the runaway version. */
  best: number;
  /** Calls open when the reader reached the page step of the Nested rule. */
  sawPage: boolean;
  goals: Record<Goal, boolean>;
}

export type Action =
  | { type: "preset"; index: number }
  | { type: "edit"; src: string }
  | { type: "wrap" }
  | { type: "unclose" }
  | { type: "leftRecursive" }
  | { type: "step" }
  | { type: "back" }
  | { type: "run" }
  | { type: "to"; token: number }
  | { type: "reset" };

export const init = (): State => ({ src: PRESETS[1].src, leftRecursive: false, shown: 0, best: 0, sawPage: false, goals: { deep: false, unclosed: false, loop: false } });

const MAX_WRAPS = 6;
export const canWrap = (src: string) => src.includes("{") && src.includes("}") && (src.match(/\bif p99 > 300 \{/g) ?? []).length < MAX_WRAPS;
/** Put the body of the rule inside one more `if`. */
export function wrap(src: string): string {
  const a = src.indexOf("{"), b = src.lastIndexOf("}");
  return a < 0 || b < a ? src : `${src.slice(0, a + 1)} if p99 > 300 { ${src.slice(a + 1, b).trim()} } }`;
}

/** Events to show so that everything before token `i` is done and the call that will take it is open. */
export function eventsUntil(p: Parse, i: number): number {
  const k = p.events.findIndex((e) => (e.type === "take" || e.type === "error" || e.type === "overflow") && e.at === i);
  return k < 0 ? p.events.length : p.events[k].type === "take" ? k : k + 1;
}

function show(st: State, shown: number): State {
  const p = parse(st.src, st.leftRecursive);
  const seen = p.events.slice(0, shown);
  const depth = deepest(seen);
  const best = st.leftRecursive ? st.best : Math.max(st.best, depth);
  const pageAt = p.tokens.findIndex((t) => t.text === "page");
  return {
    ...st, shown, best,
    sawPage: st.sawPage || (st.src === PRESETS[1].src && !st.leftRecursive && cursor(p.events, shown) >= pageAt),
    goals: {
      deep: st.goals.deep || best >= 9,
      unclosed: st.goals.unclosed || seen.some((e) => e.type === "error" && e.message.includes("never closed")),
      loop: st.goals.loop || seen.some((e) => e.type === "overflow"),
    },
  };
}

export function step(st: State, a: Action): State {
  const p = parse(st.src, st.leftRecursive);
  switch (a.type) {
    case "reset": return init();
    case "preset": return { ...st, src: PRESETS[a.index].src, shown: 0 };
    case "edit": return { ...st, src: a.src, shown: 0 };
    case "wrap": return canWrap(st.src) ? { ...st, src: wrap(st.src), shown: 0 } : st;
    case "unclose": { const b = st.src.lastIndexOf("}"); return b < 0 ? st : { ...st, src: (st.src.slice(0, b) + st.src.slice(b + 1)).trimEnd(), shown: 0 }; }
    case "leftRecursive": return { ...st, leftRecursive: !st.leftRecursive, shown: 0 };
    case "step": return st.shown >= p.events.length ? st : show(st, st.shown + 1);
    case "back": return { ...st, shown: Math.max(0, st.shown - 1) };
    case "run": return show(st, p.events.length);
    case "to": return show(st, eventsUntil(p, a.token));
  }
}
