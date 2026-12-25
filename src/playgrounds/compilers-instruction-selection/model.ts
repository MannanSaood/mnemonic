// Instruction-selection playground: an expression tree, a table of instructions with shapes and
// costs, and a reader who covers the tree from the root down.
//
// Purpose. After this, the reader can answer: "How does a compiler pick instructions for an
// expression?" It covers all steps with instruction shapes at the lowest total cost. The largest
// instruction is often the best, and not always, so the costs have to be added up.
//
// The best cover is found by the real method, best costs from the leaves up. Costs are rough
// cycle counts. A scaled address with a constant is slow in lea and free in a load, as on many
// x86-64 CPUs.

export interface Node { id: number; op: "reg" | "const" | "add" | "mul" | "load"; val?: string; kids: Node[] }
let next = 0;
const n = (op: Node["op"], kids: Node[] = [], val?: string): Node => ({ id: next++, op, kids, val });
const address = () => n("add", [n("add", [n("reg", [], "rows"), n("mul", [n("reg", [], "i"), n("const", [], "8")])]), n("const", [], "16")]);
export type Tree = "value" | "address";
export const TREES: Record<Tree, { name: string; text: string; root: Node }> = {
  value: { name: "The value", text: "load(rows + i * 8 + 16)", root: n("load", [address()]) },
  address: { name: "The address", text: "rows + i * 8 + 16", root: address() },
};
export function nodes(t: Node): Node[] { return [t, ...t.kids.flatMap(nodes)]; }

/** "_" is a part left to another instruction, "#" any constant, "8" that constant. */
type Shape = "_" | "#" | "8" | [Node["op"], ...Shape[]];
export interface Rule { asm: string; shape: Shape; cost: number }
export type Cpu = "x86" | "arm";
const scaled: Shape = ["add", "_", ["mul", "_", "8"]];
export const RULES: Record<Cpu, Rule[]> = {
  x86: [
    { asm: "mov r, #", shape: "#", cost: 1 },
    { asm: "add r, r", shape: ["add", "_", "_"], cost: 1 },
    { asm: "add r, #", shape: ["add", "_", "#"], cost: 1 },
    { asm: "imul r, r", shape: ["mul", "_", "_"], cost: 3 },
    { asm: "shl r, 3", shape: ["mul", "_", "8"], cost: 1 },
    { asm: "lea r, [r + r*8]", shape: scaled, cost: 1 },
    { asm: "lea r, [r + r*8 + #]", shape: ["add", scaled, "#"], cost: 3 },
    { asm: "mov r, [r]", shape: ["load", "_"], cost: 4 },
    { asm: "mov r, [r + #]", shape: ["load", ["add", "_", "#"]], cost: 4 },
    { asm: "mov r, [r + r*8 + #]", shape: ["load", ["add", scaled, "#"]], cost: 4 },
  ],
  arm: [
    { asm: "mov r, #", shape: "#", cost: 1 },
    { asm: "add r, r, r", shape: ["add", "_", "_"], cost: 1 },
    { asm: "add r, r, #", shape: ["add", "_", "#"], cost: 1 },
    { asm: "mul r, r, r", shape: ["mul", "_", "_"], cost: 3 },
    { asm: "lsl r, r, 3", shape: ["mul", "_", "8"], cost: 1 },
    { asm: "add r, r, r, lsl 3", shape: scaled, cost: 1 },
    { asm: "ldr r, [r]", shape: ["load", "_"], cost: 4 },
    { asm: "ldr r, [r, #]", shape: ["load", ["add", "_", "#"]], cost: 4 },
  ],
};

export interface Match { rule: number; covers: number[]; parts: Node[]; cost: number }
function match(s: Shape, t: Node): { covers: number[]; parts: Node[] } | null {
  if (s === "_") return { covers: [], parts: t.op === "reg" ? [] : [t] };
  if (s === "#" || s === "8") return t.op === "const" && (s === "#" || t.val === s) ? { covers: [t.id], parts: [] } : null;
  const [op, ...kids] = s;
  if (op !== t.op) return null;
  const out = { covers: [t.id], parts: [] as Node[] };
  for (const [i, k] of kids.entries()) {
    const m = match(k, t.kids[i]);
    if (!m) return null;
    out.covers.push(...m.covers); out.parts.push(...m.parts);
  }
  return out;
}
export const matches = (cpu: Cpu, t: Node): Match[] => RULES[cpu].flatMap((r, rule) => { const m = match(r.shape, t); return m ? [{ rule, cost: r.cost, ...m }] : []; });

export interface Cover { cost: number; picks: Match[] }
/** The cheapest cover, from the leaves up. */
export function best(cpu: Cpu, t: Node): Cover {
  return matches(cpu, t).map((m) => {
    const below = m.parts.map((p) => best(cpu, p));
    return { cost: m.cost + below.reduce((s, b) => s + b.cost, 0), picks: [m, ...below.flatMap((b) => b.picks)] };
  }).reduce((a, b) => (b.cost < a.cost || (b.cost === a.cost && b.picks.length < a.picks.length) ? b : a));
}
/** Always the smallest or always the largest instruction. */
export function greedy(cpu: Cpu, t: Node, largest: boolean): Cover {
  const m = matches(cpu, t).reduce((a, b) => ((largest ? b.covers.length > a.covers.length : b.covers.length < a.covers.length) ? b : a));
  const below = m.parts.map((p) => greedy(cpu, p, largest));
  return { cost: m.cost + below.reduce((s, b) => s + b.cost, 0), picks: [m, ...below.flatMap((b) => b.picks)] };
}

export type GoalId = "plain" | "one" | "large" | "port";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "plain", text: "Cover The value with six small instructions." },
  { id: "one", text: "Cover The value with a single instruction." },
  { id: "large", text: "Cover The address with the largest instruction, and then beat it." },
  { id: "port", text: "Find the best cover of The value on ARM64." },
];
export interface State { cpu: Cpu; tree: Tree; picks: Match[]; done: number | null; largeCost: number | null; bestSeen: Record<string, number>; goals: Record<GoalId, boolean> }
export type Action = { type: "cpu"; cpu: Cpu } | { type: "tree"; tree: Tree } | { type: "pick"; rule: number } | { type: "undo" } | { type: "clear" } | { type: "reset" };
export const init = (): State => ({ cpu: "x86", tree: "value", picks: [], done: null, largeCost: null, bestSeen: {}, goals: { plain: false, one: false, large: false, port: false } });

/** Steps that still need an instruction. The first one is next. */
export function open(s: State): Node[] {
  const queue = [TREES[s.tree].root];
  for (const p of s.picks) queue.splice(0, 1, ...p.parts);
  return queue;
}
export const cost = (s: State) => s.picks.reduce((c, p) => c + p.cost, 0);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "cpu": return { ...s, cpu: a.cpu, picks: [], done: null };
    case "tree": return { ...s, tree: a.tree, picks: [], done: null };
    case "undo": return { ...s, picks: s.picks.slice(0, -1), done: null };
    case "clear": return { ...s, picks: [], done: null };
    case "reset": return init();
    case "pick": {
      const at = open(s)[0], m = at && matches(s.cpu, at).find((x) => x.rule === a.rule);
      if (!m) return s;
      const t = { ...s, picks: [...s.picks, m] };
      if (open(t).length) return t;
      const c = cost(t), goals = { ...s.goals }, key = `${s.cpu} ${s.tree}`;
      let largeCost = s.largeCost;
      if (s.tree === "value" && t.picks.length === 6) goals.plain = true;
      if (s.tree === "value" && t.picks.length === 1) goals.one = true;
      if (s.tree === "address" && s.cpu === "x86") {
        if (t.picks.length === 1) largeCost = c;
        else if (largeCost !== null && c < largeCost) goals.large = true;
      }
      if (s.cpu === "arm" && s.tree === "value" && c === best("arm", TREES.value.root).cost) goals.port = true;
      return { ...t, done: c, goals, largeCost, bestSeen: { ...s.bestSeen, [key]: Math.min(s.bestSeen[key] ?? Infinity, c) } };
    }
  }
}
