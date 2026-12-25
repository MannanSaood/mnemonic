// Structural induction playground: a filter builder writes SQL text for filters of any shape.
//
// After this, the reader can answer: "Filters nest without limit. How can I be sure that my
// renderer is right for all of them?"
// Core insight: check each way of building a filter once, on parts that already keep the promise.
// Twelve small checks then cover trillions of filters, and one failed check is a leak.
//
// Pure. `render` writes the text, `read` parses it with SQL's precedence (NOT, AND, OR), and the
// wrong structure is found by comparing the two trees.

export type Leaf = "mine" | "paid" | "refunded";
export type Op = "and" | "or" | "not";
export type Kind = Leaf | Op;
export type Filter = { kind: Leaf } | { kind: "and" | "or"; parts: [Filter, Filter] } | { kind: "not"; parts: [Filter] };
export type Brackets = Record<Op, boolean>;

export const LEAVES: Leaf[] = ["mine", "paid", "refunded"];
export const OPS: Op[] = ["and", "or", "not"];
export const LEAF_TEXT: Record<Leaf, string> = { mine: "merchant = 7", paid: "status = 'paid'", refunded: "status = 'refunded'" };
/** Levels of operators the builder allows. */
export const MAX_DEPTH = 3;

export interface Order { id: number; merchant: number; status: "open" | "paid" | "refunded" }
export const ORDERS: Order[] = [7, 9].flatMap((merchant) =>
  (["open", "paid", "refunded"] as const).map((status, i) => ({ id: (merchant === 7 ? 101 : 201) + i, merchant, status })));

export const leaf = (kind: Leaf): Filter => ({ kind });
export const and = (a: Filter, b: Filter): Filter => ({ kind: "and", parts: [a, b] });
export const or = (a: Filter, b: Filter): Filter => ({ kind: "or", parts: [a, b] });
export const not = (a: Filter): Filter => ({ kind: "not", parts: [a] });
const isLeaf = (f: Filter): f is { kind: Leaf } => !("parts" in f);
export const depth = (f: Filter): number => (isLeaf(f) ? 0 : 1 + Math.max(...f.parts.map(depth)));

export function matches(f: Filter, o: Order): boolean {
  switch (f.kind) {
    case "mine": return o.merchant === 7;
    case "paid": case "refunded": return o.status === f.kind;
    case "and": return matches(f.parts[0], o) && matches(f.parts[1], o);
    case "or": return matches(f.parts[0], o) || matches(f.parts[1], o);
    case "not": return !matches(f.parts[0], o);
  }
}

export function render(f: Filter, b: Brackets): string {
  if (isLeaf(f)) return LEAF_TEXT[f.kind];
  const text = f.kind === "not" ? `NOT ${render(f.parts[0], b)}` : f.parts.map((p) => render(p, b)).join(f.kind === "and" ? " AND " : " OR ");
  return b[f.kind] ? `(${text})` : text;
}

/** Read the text the way SQL does: NOT binds tightest, then AND, then OR. */
export function read(text: string): Filter {
  const tokens = text.match(/[()]|\b(?:AND|OR|NOT)\b|\w+ = (?:'\w+'|\d+)/g) ?? [];
  let at = 0;
  const unary = (): Filter => {
    const t = tokens[at++];
    if (t === "NOT") return not(unary());
    if (t === "(") { const f = any(); at++; return f; }
    const kind = LEAVES.find((l) => LEAF_TEXT[l] === t);
    if (!kind) throw new Error(`unexpected ${t} in ${text}`);
    return leaf(kind);
  };
  const all = (): Filter => { let f = unary(); while (tokens[at] === "AND") { at++; f = and(f, unary()); } return f; };
  const any = (): Filter => { let f = all(); while (tokens[at] === "OR") { at++; f = or(f, all()); } return f; };
  return any();
}

/** The structure, with (a AND b) AND c and a AND (b AND c) written alike. */
export function outline(f: Filter): string {
  if (isLeaf(f)) return f.kind;
  if (f.kind === "not") return `not(${outline(f.parts[0])})`;
  const flat = (g: Filter): string[] => (g.kind === f.kind ? (g as { parts: Filter[] }).parts.flatMap(flat) : [outline(g)]);
  return `${f.kind}(${flat(f).join(",")})`;
}
export const survives = (f: Filter, b: Brackets) => outline(read(render(f, b))) === outline(f);

export interface Run { text: string; readAs: string; same: boolean; rows: { order: Order; wanted: boolean; got: boolean }[]; leaked: Order[] }
const ALL: Brackets = { and: true, or: true, not: true };
export function run(f: Filter, b: Brackets): Run {
  const text = render(f, b), back = read(text);
  const rows = ORDERS.map((order) => ({ order, wanted: matches(f, order), got: matches(back, order) }));
  return { text, readAs: render(back, ALL), same: outline(back) === outline(f), rows, leaked: rows.filter((r) => r.got && !r.wanted).map((r) => r.order) };
}

/** The smallest filter in which `parent` contains `child`. "leaf" stands for any comparison. */
export function pair(parent: Op, child: Op | "leaf"): Filter {
  const c = child === "leaf" ? leaf("paid") : child === "not" ? not(leaf("paid")) : child === "and" ? and(leaf("paid"), leaf("refunded")) : or(leaf("paid"), leaf("refunded"));
  return parent === "not" ? not(c) : parent === "and" ? and(leaf("mine"), c) : or(leaf("mine"), c);
}
export const CHILDREN: (Op | "leaf")[] = ["leaf", "and", "or", "not"];
export interface Check { parent: Op; child: Op | "leaf"; ok: boolean }
export const checks = (b: Brackets): Check[] => OPS.flatMap((parent) => CHILDREN.map((child) => ({ parent, child, ok: survives(pair(parent, child), b) })));

/** How many filters nest at most `d` operators deep, and how many of them are read back right. */
export function count(d: number, b: Brackets): { all: number; right: number } {
  const ok = new Map(checks(b).map((c) => [`${c.parent}>${c.child}`, c.ok]));
  let all = LEAVES.length;
  let right: Record<Op | "leaf", number> = { leaf: LEAVES.length, and: 0, or: 0, not: 0 };
  for (let i = 0; i < d; i++) {
    const fits = (p: Op) => CHILDREN.reduce((t, c) => t + (ok.get(`${p}>${c}`) ? right[c] : 0), 0);
    right = { leaf: LEAVES.length, and: fits("and") ** 2, or: fits("or") ** 2, not: fits("not") };
    all = LEAVES.length + all + 2 * all * all;
  }
  return { all, right: right.leaf + right.and + right.or + right.not };
}

export const at = (f: Filter, path: number[]): Filter => path.reduce<Filter>((g, i) => (isLeaf(g) ? g : g.parts[i] ?? g), f);
function put(f: Filter, path: number[], to: Filter): Filter {
  if (path.length === 0 || isLeaf(f)) return to;
  const parts = f.parts.map((p, i) => (i === path[0] ? put(p, path.slice(1), to) : p));
  return { ...f, parts } as Filter;
}
/** Change one node. An operator keeps what it can of the parts below. */
function turn(f: Filter, kind: Kind): Filter {
  if (kind === "mine" || kind === "paid" || kind === "refunded") return leaf(kind);
  const [a, b] = isLeaf(f) ? [f, undefined] : f.parts as Filter[];
  if (kind === "not") return not(a);
  return { kind, parts: [a, b ?? leaf(a.kind === "refunded" ? "paid" : "refunded")] };
}

export const CHALLENGES = [
  { id: "leak", text: "Build a filter that hands out an order of merchant 9 which it should not." },
  { id: "proof", text: "Make all 12 checks pass." },
  { id: "few", text: "Make all 12 pass with brackets on only two operators." },
] as const;
export type Prediction = "twelve" | "trillions" | "never";
export interface State {
  filter: Filter; selected: number[]; brackets: Brackets;
  prediction: Prediction | null; revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "select"; path: number[] }
  | { type: "turn"; kind: Kind }
  | { type: "pair"; parent: Op; child: Op | "leaf" }
  | { type: "brackets"; op: Op }
  | { type: "reset" };

export const init = (): State => ({
  filter: and(leaf("mine"), leaf("paid")), selected: [1], brackets: { and: false, or: false, not: false },
  prediction: null, revealed: false, done: { leak: false, proof: false, few: false },
});
function score(s: State): State {
  const proof = checks(s.brackets).every((c) => c.ok), on = OPS.filter((o) => s.brackets[o]).length;
  const leak = run(s.filter, s.brackets).leaked.some((o) => o.merchant === 9);
  return { ...s, revealed: s.revealed || proof, done: { leak: s.done.leak || leak, proof: s.done.proof || proof, few: s.done.few || (proof && on === 2) } };
}
/** Would this change nest the filter too deep? */
export const tooDeep = (s: State, kind: Kind) => depth(put(s.filter, s.selected, turn(at(s.filter, s.selected), kind))) > MAX_DEPTH;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "select": return { ...s, selected: a.path };
    case "turn": return tooDeep(s, a.kind) ? s : score({ ...s, filter: put(s.filter, s.selected, turn(at(s.filter, s.selected), a.kind)) });
    case "pair": return score({ ...s, filter: pair(a.parent, a.child), selected: a.parent === "not" ? [0] : [1] });
    case "brackets": return score({ ...s, brackets: { ...s.brackets, [a.op]: !s.brackets[a.op] } });
    case "reset": return init();
  }
}
