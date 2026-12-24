// Register-allocation playground: a small billing loop with nine values and too few registers.
// The reader picks what goes to memory and pays for it once per line of the invoice.
//
// Purpose. After this, the reader can answer: "How many registers does this code need, and what
// should go to memory when there are fewer?" It needs as many as there are values alive at the
// busiest point. When something has to go, a value that the loop does not touch costs two
// accesses, and a value inside the loop costs some on every turn.
//
// The parts are real: liveness is computed backwards over the instructions until nothing
// changes, the clash graph comes from it, and the allocator takes values out of the graph and
// puts them back. One simplification: an instruction may use a value straight from memory. Real
// allocators often need a register for a moment to load it.

export type ValueId = "p" | "n" | "ship" | "total" | "price" | "tax" | "line" | "due" | "points";
export const VALUES: ValueId[] = ["p", "n", "ship", "total", "price", "tax", "line", "due", "points"];
export const JOB: Record<ValueId, string> = {
  p: "where the next invoice line is", n: "how many lines are left", ship: "the shipping charge", total: "the running total",
  price: "the price of this line", tax: "the tax of this line", line: "price and tax together", due: "what the customer owes", points: "loyalty points",
};

export interface Ins { text: string; def?: ValueId; uses: ValueId[]; loop: boolean; jump?: number }
const LOOP_START = 4;
export const CODE: Ins[] = [
  { text: "p = first line", def: "p", uses: [], loop: false },
  { text: "n = line count", def: "n", uses: [], loop: false },
  { text: "ship = shipping", def: "ship", uses: [], loop: false },
  { text: "total = 0", def: "total", uses: [], loop: false },
  { text: "price = [p]", def: "price", uses: ["p"], loop: true },
  { text: "tax = price / 4", def: "tax", uses: ["price"], loop: true },
  { text: "line = price + tax", def: "line", uses: ["price", "tax"], loop: true },
  { text: "total = total + line", def: "total", uses: ["total", "line"], loop: true },
  { text: "p = p + 8", def: "p", uses: ["p"], loop: true },
  { text: "n = n - 1", def: "n", uses: ["n"], loop: true },
  { text: "if n > 0 repeat", uses: ["n"], loop: true, jump: LOOP_START },
  { text: "due = total + ship", def: "due", uses: ["total", "ship"], loop: false },
  { text: "points = due / 100", def: "points", uses: ["due"], loop: false },
  { text: "save(due, points)", uses: ["due", "points"], loop: false },
];

/** Which values are still needed after each instruction. Repeats until a pass changes nothing. */
export function liveAfter(code: Ins[] = CODE): Set<ValueId>[] {
  const before = code.map(() => new Set<ValueId>()), after = code.map(() => new Set<ValueId>());
  for (let changed = true; changed;) {
    changed = false;
    for (let i = code.length - 1; i >= 0; i--) {
      const next = [i + 1, ...(code[i].jump === undefined ? [] : [code[i].jump!])].filter((j) => j < code.length);
      after[i] = new Set(next.flatMap((j) => [...before[j]]));
      const now = new Set([...after[i]].filter((v) => v !== code[i].def).concat(code[i].uses));
      if (now.size !== before[i].size) { before[i] = now; changed = true; }
    }
  }
  return after;
}
export const LIVE = liveAfter();

/** Two values clash when one is written while the other is still needed. */
export function clashes(): Record<ValueId, Set<ValueId>> {
  const g = Object.fromEntries(VALUES.map((v) => [v, new Set<ValueId>()])) as Record<ValueId, Set<ValueId>>;
  CODE.forEach((ins, i) => { for (const v of LIVE[i]) if (ins.def && v !== ins.def) { g[v].add(ins.def); g[ins.def].add(v); } });
  return g;
}
export const CLASH = clashes();

/** Memory accesses if v lives in memory and the loop runs `turns` times. */
export function cost(v: ValueId, turns: number): number {
  return CODE.reduce((sum, i) => sum + ((i.def === v ? 1 : 0) + i.uses.filter((u) => u === v).length) * (i.loop ? turns : 1), 0);
}
export const total = (memory: ValueId[], turns: number) => memory.reduce((s, v) => s + cost(v, turns), 0);
export const pressure = (memory: ValueId[]) => LIVE.map((l) => [...l].filter((v) => !memory.includes(v)).length);

export type Where = Partial<Record<ValueId, number>>; // register number, or nothing for memory

/** Registers for everything that is not in memory, or null when the busiest point needs more than k. */
export function assign(memory: ValueId[], k: number): Where | null {
  const where: Where = {};
  for (const v of VALUES) {
    if (memory.includes(v)) continue;
    const taken = new Set([...CLASH[v]].map((o) => where[o]));
    const r = Array.from({ length: k }, (_, i) => i + 1).find((x) => !taken.has(x));
    if (!r) return null;
    where[v] = r;
  }
  return where;
}

/** A register each, in order of appearance, and never given back. */
export function firstCome(k: number): Where { return Object.fromEntries(VALUES.slice(0, k).map((v, i) => [v, i + 1])); }

/** Graph colouring: take values out, the easy ones first, then put them back in reverse. */
export function allocate(k: number): Where {
  let left = [...VALUES];
  const stack: ValueId[] = [];
  while (left.length) {
    const degree = (v: ValueId) => left.filter((o) => CLASH[v].has(o)).length;
    // a compiler does not know how often the loop will run, so it assumes 10
    const pick = left.find((v) => degree(v) < k) ?? left.reduce((a, b) => (cost(b, 10) / degree(b) < cost(a, 10) / degree(a) ? b : a));
    stack.push(pick);
    left = left.filter((v) => v !== pick);
  }
  const where: Where = {};
  for (const v of stack.reverse()) {
    const taken = new Set([...CLASH[v]].map((o) => where[o]));
    const r = Array.from({ length: k }, (_, i) => i + 1).find((x) => !taken.has(x));
    if (r) where[v] = r;
  }
  return where;
}
export const inMemory = (w: Where) => VALUES.filter((v) => w[v] === undefined);

/** The fewest memory accesses any choice can reach, found by trying every choice. */
export function fewest(k: number, turns: number): number {
  let best = Infinity;
  for (let bits = 0; bits < 2 ** VALUES.length; bits++) {
    const memory = VALUES.filter((_, i) => bits & (1 << i));
    if (Math.max(...pressure(memory)) <= k) best = Math.min(best, total(memory, turns));
  }
  return best;
}

/* ---------------- playground state ---------------- */

export type Method = "yours" | "first" | "graph";
export const METHODS: Method[] = ["yours", "first", "graph"];
export type GoalId = "reuse" | "cheap" | "dear" | "best4";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "reuse", text: "Fit all nine values into registers, with nothing in memory." },
  { id: "cheap", text: "With 5 registers, get by with 2 memory accesses." },
  { id: "dear", text: "With 5 registers, pick a value that costs 2,000 or more." },
  { id: "best4", text: "With 4 registers, find the cheapest choice yourself." },
];
export interface State { k: number; turns: number; memory: ValueId[]; method: Method; last: ValueId | null; tried: boolean; fits: boolean | null; goals: Record<GoalId, boolean>; seen: Record<Method, number | null> }
export type Action =
  | { type: "k"; k: number } | { type: "turns"; turns: number } | { type: "toggle"; id: ValueId }
  | { type: "try" } | { type: "method"; method: "first" | "graph" } | { type: "reset" };

const none = (): Record<Method, number | null> => ({ yours: null, first: null, graph: null });
export const init = (): State => ({ k: 5, turns: 1000, memory: [], method: "yours", last: null, tried: false, fits: null, goals: { reuse: false, cheap: false, dear: false, best4: false }, seen: none() });

/** Where everything is now, or null while the reader's choice does not fit. */
export const placement = (s: State): Where | null => s.method === "first" ? firstCome(s.k) : s.method === "graph" ? allocate(s.k) : assign(s.memory, s.k);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "k": return { ...s, k: a.k, method: "yours", fits: null, seen: none() };
    case "turns": return { ...s, turns: a.turns, method: "yours", fits: null, seen: none() };
    case "toggle": {
      const memory = VALUES.filter((v) => (v === a.id) !== s.memory.includes(v));
      return { ...s, memory, method: "yours", last: a.id, fits: null };
    }
    case "try": {
      const fits = assign(s.memory, s.k) !== null;
      const next: State = { ...s, method: "yours", tried: true, fits };
      if (!fits) return next;
      const c = total(s.memory, s.turns), goals = { ...s.goals };
      if (!s.memory.length) goals.reuse = true;
      if (s.k === 5 && c === 2) goals.cheap = true;
      if (s.k === 5 && c >= 2000) goals.dear = true;
      if (s.k === 4 && c === fewest(4, s.turns)) goals.best4 = true;
      return { ...next, goals, seen: { ...s.seen, yours: c } };
    }
    case "method": {
      const w = a.method === "first" ? firstCome(s.k) : allocate(s.k);
      return { ...s, method: a.method, tried: true, fits: true, seen: { ...s.seen, [a.method]: total(inMemory(w), s.turns) } };
    }
    case "reset": return init();
  }
}
