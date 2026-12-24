// Collapse the call tree: the cheapest way to buy capacity for the coming months, worked out by a
// recursive function that asks the same questions again and again.
//
// After this, the reader can answer: why does this recursion take exponential time, what does
// storing one answer remove, and what must be part of the name an answer is stored under?
//
// cheapest(m) is the lowest cost from month m to the end. Its options are paying month m on demand
// or a 3-month term starting at m. The tree is the real call tree of that function. Storing the
// answer for a month turns every later call for it into a lookup, and the branches below it vanish.
// With the discount rule on, only one term may be bought, so the answer also depends on whether the
// term is still available. A name without it returns answers to a different question.
// Plain state + a pure step function, so it can be tested without a browser.

/** On-demand cost per month and the flat price of a 3-month term, in thousands of dollars. */
export const DEMAND = [4, 9, 8, 3, 7, 9, 8] as const;
export const MONTHS = DEMAND.length, TERM = { months: 3, price: 18 } as const;

/** What an answer is stored under: the month, plus the number of terms left when the rule is on. */
export interface Node { m: number; left: number; cached: boolean; kids: Node[]; cost: number; plan: string[] }
type Name = (m: number, left: number) => string;
export const byMonth: Name = (m) => String(m);
export const byBoth: Name = (m, left) => `${m}/${left}`;

/** Run the real recursion from month 0 and return its call tree. `stored` says which names are remembered. */
export function callTree(rule: boolean, name: Name, stored: (key: string) => boolean): Node {
  const memo = new Map<string, Node>();
  const visit = (m: number, left: number): Node => {
    const key = name(m, left), hit = memo.get(key);
    if (hit) return { ...hit, m, left, cached: true, kids: [] };
    const node: Node = { m, left, cached: false, kids: [], cost: 0, plan: [] };
    if (m < MONTHS) {
      const pay = visit(m + 1, left);
      node.kids.push(pay);
      node.cost = DEMAND[m] + pay.cost;
      node.plan = ["1", ...pay.plan];
      if (m + TERM.months <= MONTHS && left > 0) {
        const term = visit(m + TERM.months, rule ? left - 1 : left);
        node.kids.push(term);
        if (TERM.price + term.cost < node.cost) { node.cost = TERM.price + term.cost; node.plan = ["3", ...term.plan]; }
      }
    }
    if (stored(key)) memo.set(key, node);
    return node;
  };
  return visit(0, 1);
}

export const walk = (n: Node): Node[] => [n, ...n.kids.flatMap(walk)];
export const calls = (n: Node) => walk(n).length;

export type Prediction = "3" | "8" | "27";
export type Naming = "month" | "both";
export interface State {
  rule: boolean; // at most one term
  naming: Naming;
  stored: string[]; // names the function remembers
  focus: string | null; // the question the reader pressed last
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({ rule: false, naming: "month", stored: [], focus: null, prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "toggle"; key: string } // remember or forget one answer
  | { type: "all" }
  | { type: "none" }
  | { type: "rule"; on: boolean }
  | { type: "naming"; naming: Naming }
  | { type: "reset" };

export const nameOf = (s: State): Name => (s.rule && s.naming === "both" ? byBoth : byMonth);
export const treeOf = (s: State) => callTree(s.rule, nameOf(s), (k) => s.stored.includes(k));
export const plainTree = (rule: boolean) => callTree(rule, byMonth, () => false);

/** Every distinct name in the plain tree, with how often it is asked. */
export function questions(s: State): { key: string; asked: number }[] {
  const name = nameOf(s), count = new Map<string, number>();
  for (const n of walk(plainTree(s.rule))) count.set(name(n.m, n.left), (count.get(name(n.m, n.left)) ?? 0) + 1);
  return [...count].map(([key, asked]) => ({ key, asked })).sort((a, b) => parseInt(a.key) - parseInt(b.key) || b.key.localeCompare(a.key));
}
export const allStored = (s: State) => questions(s).every((q) => s.stored.includes(q.key));

/** Does the plan on screen follow the discount rule? */
export const termsUsed = (n: Node) => n.plan.filter((p) => p === "3").length;
export const breaksRule = (s: State) => s.rule && termsUsed(treeOf(s)) > 1;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "toggle": {
      if (!questions(s).some((q) => q.key === a.key)) return s;
      const stored = s.stored.includes(a.key) ? s.stored.filter((k) => k !== a.key) : [...s.stored, a.key];
      const next = { ...s, stored, focus: a.key };
      return { ...next, revealed: s.revealed || allStored(next) };
    }
    case "all": return { ...s, stored: questions(s).map((q) => q.key), focus: null, revealed: true };
    case "none": return { ...s, stored: [], focus: null };
    case "rule": return a.on === s.rule ? s : { ...s, rule: a.on, naming: "month", stored: [], focus: null };
    case "naming": {
      if (!s.rule || a.naming === s.naming) return s;
      const next: State = { ...s, naming: a.naming, stored: [], focus: null };
      return allStored(s) ? { ...next, stored: questions(next).map((q) => q.key) } : next; // keep "all remembered" while comparing names
    }
    case "reset": return init();
  }
}

/** Calls without storage and with it, for n months and the same two options. */
export function growth(n: number): { plain: number; states: number; stored: number } {
  const c: number[] = [];
  for (let i = 0; i <= n; i++) c.push(1 + (i >= 1 ? c[i - 1] : 0) + (i >= TERM.months ? c[i - TERM.months] : 0));
  return { plain: c[n], states: n + 1, stored: 1 + n + Math.max(0, n - TERM.months + 1) }; // one call per link, plus the first
}
export const big = (x: number) =>
  x < 1e6 ? x.toLocaleString("en") : x < 1e9 ? `${(x / 1e6).toFixed(0)} million` : x < 1e12 ? `${(x / 1e9).toFixed(0)} billion` : `${(x / 1e12).toLocaleString("en", { maximumFractionDigits: 0 })} trillion`;

/** The tree laid out for drawing: leaves share the width, parents sit above the middle of their children. */
export interface Spot { node: Node; path: string; x: number; depth: number; parent: { x: number; depth: number } | null }
export function layout(root: Node): { spots: Spot[]; leaves: number; depth: number } {
  const spots: Spot[] = [];
  let leaves = 0, deepest = 0;
  const place = (n: Node, depth: number, path: string): Spot => {
    deepest = Math.max(deepest, depth);
    const kids = n.kids.map((k, i) => place(k, depth + 1, `${path}${i}`));
    const spot: Spot = { node: n, path, depth, x: kids.length ? (kids[0].x + kids[kids.length - 1].x) / 2 : leaves++, parent: null };
    for (const k of kids) k.parent = { x: spot.x, depth };
    spots.push(spot);
    return spot;
  };
  place(root, 0, "r");
  return { spots, leaves, depth: deepest };
}

/** The plan in words, with months counted from 1. */
export function planText(plan: string[]): string {
  const out: string[] = [];
  let m = 1;
  for (const p of plan) {
    if (p === "3") { out.push(`term for months ${m} to ${m + 2}`); m += 3; } else { out.push(`month ${m} on demand`); m++; }
  }
  return out.join(", ");
}

/** What the last press did. */
export function note(s: State): string {
  const qs = questions(s);
  if (s.focus === null) return s.stored.length ? "Every answer is worked out once. The outlined boxes are lookups." : `${calls(plainTree(s.rule))} calls, and only ${qs.length} different questions. Press a question to remember its answer.`;
  const q = qs.find((x) => x.key === s.focus)!, on = s.stored.includes(s.focus);
  if (!on) return `Forgot the answer to "${label(s, s.focus)}". It is worked out again every time.`;
  if (q.asked === 1) return `"${label(s, s.focus)}" is asked only once, so remembering it saves nothing.`;
  const before = calls(treeOf({ ...s, stored: s.stored.filter((k) => k !== s.focus) })), after = calls(treeOf(s));
  return before === after
    ? `Remembered "${label(s, s.focus)}". It removes no calls now: ${s.focus.startsWith(String(MONTHS)) ? "there is nothing below them" : "nothing asks for it a second time any more"}.`
    : `Remembered "${label(s, s.focus)}". Later calls for it became lookups, and ${before - after} ${before - after === 1 ? "call" : "calls"} below them disappeared.`;
}
export function label(s: State, key: string): string {
  const [m, left] = key.split("/");
  const base = Number(m) === MONTHS ? "nothing left to cover" : `from month ${Number(m) + 1} on`;
  return left === undefined ? base : `${base}, ${left === "1" ? "term available" : "term used"}`;
}

/** The closing sentence, from the reader's own choices. */
export function summary(s: State): string {
  if (!s.stored.length) return "";
  const t = treeOf(s), plain = calls(plainTree(s.rule)), now = calls(t), n = questions(s).length;
  if (breaksRule(s)) return `Your function answered in ${now} calls instead of ${plain}, and the answer is wrong. It bought ${termsUsed(t)} terms when only one is allowed. The stored cost for a month was worked out with the term still available, and it was reused after the term was gone. Everything the answer depends on belongs in its name.`;
  if (!allStored(s)) return `You remembered ${s.stored.length} of ${n} answers, and the tree went from ${plain} calls to ${now}. The cost is still $${t.cost}k, because a stored answer is the same answer.`;
  const g24 = growth(24), g60 = growth(60);
  return s.rule
    ? `With the term in the name there are ${n} questions instead of ${MONTHS + 1}, and ${now} calls instead of ${plain}. The plan costs $${t.cost}k and follows the rule. A longer name means more answers to store, and each one is right.`
    : `Your tree shrank from ${plain} calls to ${now}: ${n} answers worked out once, and ${now - n} lookups. The plan costs $${t.cost}k either way. For 24 months it is ${big(g24.plain)} calls against ${g24.stored}, and for 60 months about ${big(g60.plain)} against ${g60.stored}.`;
}
