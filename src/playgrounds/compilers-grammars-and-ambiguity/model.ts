// After this, the reader can answer: why did two correct parsers read one formula two ways, and what
// has to change in the grammar so that only the meant tree is left?
// Insight: every point where the grammar lets you choose is another tree, and another answer.
// The model holds real productions, enumerates every parse tree from them, and lets the reader
// derive a tree by choosing which operator to split at.

export type Op = "+" | "-" | "*";
export type GrammarId = "one" | "left" | "right";
export interface Formula { nums: number[]; ops: Op[] }
/** A finished tree: a number, or an operator with the index it has in the formula. */
export type Tree = { num: number } | { at: number; l: Tree; r: Tree };

type Rule = { unit: string } | { l: string; ops: Op[]; r: string } | "number";
interface Grammar { start: string; rules: Record<string, Rule[]>; label: string; text: string[]; note: string }

export const GRAMMARS: Record<GrammarId, Grammar> = {
  one: {
    start: "expr", label: "One rule",
    rules: { expr: [{ l: "expr", ops: ["+", "-", "*"], r: "expr" }, "number"] },
    text: ["expr = expr op expr | number", "op = + | - | *"],
    note: "Any operator may be the top of the tree.",
  },
  left: {
    start: "sum", label: "Levels, group left",
    rules: {
      sum: [{ l: "sum", ops: ["+", "-"], r: "product" }, { unit: "product" }],
      product: [{ l: "product", ops: ["*"], r: "number" }, { unit: "number" }],
      number: ["number"],
    },
    text: ["sum = sum ( + | - ) product | product", "product = product * number | number"],
    note: "The right side of a minus is a product, so it cannot hold another minus.",
  },
  right: {
    start: "sum", label: "Levels, group right",
    rules: {
      sum: [{ l: "product", ops: ["+", "-"], r: "sum" }, { unit: "product" }],
      product: [{ l: "number", ops: ["*"], r: "product" }, { unit: "number" }],
      number: ["number"],
    },
    text: ["sum = product ( + | - ) sum | product", "product = number * product | number"],
    note: "The left side of a minus is a product, so it cannot hold another minus.",
  },
};
export const GRAMMAR_IDS = Object.keys(GRAMMARS) as GrammarId[];

/** Every parse tree of the whole formula, straight from the productions. */
export function trees(g: GrammarId, f: Formula, lo = 0, hi = f.nums.length - 1, name = GRAMMARS[g].start): Tree[] {
  return GRAMMARS[g].rules[name].flatMap((r): Tree[] => {
    if (r === "number") return lo === hi ? [{ num: f.nums[lo] }] : [];
    if ("unit" in r) return trees(g, f, lo, hi, r.unit);
    const out: Tree[] = [];
    for (let i = lo; i < hi; i++) {
      if (!r.ops.includes(f.ops[i])) continue;
      const right = trees(g, f, i + 1, hi, r.r);
      if (right.length) for (const l of trees(g, f, lo, i, r.l)) for (const x of right) out.push({ at: i, l, r: x });
    }
    return out;
  });
}

const APPLY: Record<Op, (a: number, b: number) => number> = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b };
export const value = (t: Tree, f: Formula): number => ("num" in t ? t.num : APPLY[f.ops[t.at]](value(t.l, f), value(t.r, f)));
export const show = (t: Tree, f: Formula, top = true): string =>
  "num" in t ? String(t.num) : `${top ? "" : "("}${show(t.l, f, false)} ${f.ops[t.at]} ${show(t.r, f, false)}${top ? "" : ")"}`;
export const formulaText = (f: Formula) => f.nums.map((n, i) => (i ? `${f.ops[i - 1]} ${n}` : `${n}`)).join(" ");
/** What arithmetic means: times first, then left to right. */
export const meant = (f: Formula) => value(trees("left", f)[0], f);

/* ---------- building one tree by hand ---------- */
/** A piece of the formula. `split` is the operator chosen for it; none means it is still a rule name. */
export interface Part { lo: number; hi: number; split: number | null; l?: Part; r?: Part }
export function build(f: Formula, splits: number[]): Part {
  const make = (lo: number, hi: number): Part => {
    const s = splits.find((i) => i >= lo && i < hi);
    return s === undefined ? { lo, hi, split: null } : { lo, hi, split: s, l: make(lo, s), r: make(s + 1, hi) };
  };
  return make(0, f.nums.length - 1);
}
export const pending = (p: Part): Part[] => (p.split === null ? (p.lo === p.hi ? [] : [p]) : [...pending(p.l!), ...pending(p.r!)]);

/** The rule name that a piece still has to be read with. */
export function ruleOf(g: GrammarId, f: Formula, p: Part): string {
  if (g === "one") return "expr";
  return f.ops.slice(p.lo, p.hi).some((o) => o !== "*") ? "sum" : "product";
}

/** Operators that some parse tree puts at the top of this piece. */
export function legal(g: GrammarId, f: Formula, p: Part): number[] {
  if (p.lo === p.hi) return [];
  return [...new Set(trees(g, f, p.lo, p.hi, ruleOf(g, f, p)).map((t) => ("num" in t ? -1 : t.at)))].sort((a, b) => a - b);
}

/** The line of the derivation: numbers that are settled, rule names for what is not. */
export function line(g: GrammarId, f: Formula, splits: number[]): string {
  const go = (p: Part): string => (p.split === null ? (p.lo === p.hi ? String(f.nums[p.lo]) : ruleOf(g, f, p)) : `${go(p.l!)} ${f.ops[p.split]} ${go(p.r!)}`);
  return go(build(f, splits));
}

function refuse(g: GrammarId, f: Formula, p: Part, i: number): string {
  const op = f.ops[i];
  const inside = f.ops.slice(p.lo, p.hi);
  if (op === "*" && inside.some((o) => o !== "*")) return `Not here. Splitting at this * would leave a ${inside.find((o) => o !== "*")} inside a product, and product has no rule for it.`;
  const side = g === "left" ? "right" : "left";
  const kind = op === "*" ? "number" : "product";
  return `Not here. This would leave another ${op === "*" ? "*" : "+ or -"} on the ${side}, and the ${side} side must be a ${kind}.`;
}

/* ---------- state ---------- */
export const PRESETS: { label: string; f: Formula }[] = [
  { label: "100 - 20 - 10", f: { nums: [100, 20, 10], ops: ["-", "-"] } },
  { label: "100 - 20 * 3", f: { nums: [100, 20, 3], ops: ["-", "*"] } },
  { label: "100 + 20 + 10", f: { nums: [100, 20, 10], ops: ["+", "+"] } },
];
export const MAX_OPS = 6;
export const GOALS = [
  { id: "both", text: "Find both trees of 100 - 20 - 10 with One rule" },
  { id: "many", text: "Make a formula that One rule reads in 14 ways" },
  { id: "forced", text: "Finish a tree where every split had one choice" },
  { id: "wrong", text: "Find a grammar with one tree and the wrong answer" },
] as const;
export type GoalId = (typeof GOALS)[number]["id"];

export interface State {
  grammar: GrammarId; f: Formula; splits: number[];
  found: string[]; // trees finished with this grammar and formula, as text
  refusal: string | null;
  goals: Record<GoalId, boolean>;
  sawBoth: boolean;
}
export type Action =
  | { type: "grammar"; id: GrammarId } | { type: "preset"; index: number } | { type: "add"; op: Op }
  | { type: "split"; op: number } | { type: "again" } | { type: "all" } | { type: "reset" };

const fresh = { splits: [] as number[], found: [] as string[], refusal: null };
export const init = (): State => ({ grammar: "one", f: PRESETS[0].f, ...fresh, goals: { both: false, many: false, forced: false, wrong: false }, sawBoth: false });
export const complete = (s: State) => pending(build(s.f, s.splits)).length === 0;
export const answers = (s: { grammar: GrammarId; f: Formula }) => [...new Set(trees(s.grammar, s.f).map((t) => value(t, s.f)))].sort((a, b) => a - b);

function judge(s: State): State {
  const total = trees(s.grammar, s.f).length, ans = answers(s);
  const goals = { ...s.goals };
  const both = s.grammar === "one" && formulaText(s.f) === PRESETS[0].label && s.found.length === 2;
  if (both) goals.both = true;
  if (s.grammar === "one" && total >= 14) goals.many = true;
  if (s.grammar !== "one" && complete(s) && s.f.ops.length > 1) goals.forced = true;
  if (total === 1 && complete(s) && ans[0] !== meant(s.f)) goals.wrong = true;
  return { ...s, goals, sawBoth: s.sawBoth || both };
}

const ADD: Record<Op, number[]> = { "-": [5, 2, 4, 1], "+": [5, 2, 4, 1], "*": [3, 2, 2, 2] };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "grammar": return judge({ ...s, ...fresh, grammar: a.id });
    case "preset": return judge({ ...s, ...fresh, f: PRESETS[a.index].f });
    case "add": {
      if (s.f.ops.length >= MAX_OPS) return s;
      const n = ADD[a.op][(s.f.ops.length - 2) % 4];
      return judge({ ...s, ...fresh, f: { nums: [...s.f.nums, n], ops: [...s.f.ops, a.op] } });
    }
    case "split": {
      const p = pending(build(s.f, s.splits)).find((x) => a.op >= x.lo && a.op < x.hi);
      if (!p) return s;
      if (!legal(s.grammar, s.f, p).includes(a.op)) return { ...s, refusal: refuse(s.grammar, s.f, p, a.op) };
      const next = { ...s, splits: [...s.splits, a.op], refusal: null };
      if (complete(next)) {
        const text = show(asTree(build(s.f, next.splits), s.f), s.f);
        if (!s.found.includes(text)) next.found = [...s.found, text];
      }
      return judge(next);
    }
    case "again": return { ...s, splits: [], refusal: null };
    case "all": return judge({ ...s, found: [...new Set([...s.found, ...trees(s.grammar, s.f).map((t) => show(t, s.f))])] });
  }
}

export function asTree(p: Part, f: Formula): Tree {
  return p.split === null ? { num: f.nums[p.lo] } : { at: p.split, l: asTree(p.l!, f), r: asTree(p.r!, f) };
}
/** The value of a finished tree given as text (used for the list of trees found). */
export function valueOf(text: string, s: { grammar: GrammarId; f: Formula }): number {
  return value(trees(s.grammar, s.f).find((t) => show(t, s.f) === text)!, s.f);
}
