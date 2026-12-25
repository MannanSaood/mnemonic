// Instruction-scheduling playground: nine instructions, an order the reader can change, and a CPU
// that waits when an input has not arrived.
//
// Purpose. After this, the reader can answer: "Which instruction may fill a gap?" One that needs
// nothing from what the CPU waits for, through registers or through memory. Filling the gaps gets
// the time down to the longest chain and no further.
//
// The block is really executed in the chosen order, so a wrong order gives wrong numbers. The CPU
// starts at most one instruction per cycle. Latencies are typical small values: load 4,
// multiply 3, add and store 1.

export type Op = "load" | "mul" | "add" | "store";
export interface Ins { id: number; op: Op; out: string; ins: string[]; text: string; group: "main" | "points" }
export const BLOCK: Ins[] = [
  { id: 1, op: "load", out: "a", ins: ["[price]"], text: "a = load [price]", group: "main" },
  { id: 2, op: "mul", out: "b", ins: ["a", "qty"], text: "b = a * qty", group: "main" },
  { id: 3, op: "store", out: "[total]", ins: ["b"], text: "store b in [total]", group: "main" },
  { id: 4, op: "load", out: "c", ins: ["[total]"], text: "c = load [total]", group: "main" },
  { id: 5, op: "mul", out: "d", ins: ["c", "rate"], text: "d = c * rate", group: "main" },
  { id: 6, op: "store", out: "[fee]", ins: ["d"], text: "store d in [fee]", group: "main" },
  { id: 7, op: "load", out: "p", ins: ["[points]"], text: "p = load [points]", group: "points" },
  { id: 8, op: "add", out: "q", ins: ["p", "one"], text: "q = p + 1", group: "points" },
  { id: 9, op: "store", out: "[points]", ins: ["q"], text: "store q in [points]", group: "points" },
];
export const CYCLES: Record<Op, number> = { load: 4, mul: 3, add: 1, store: 1 };
export const SOURCE = BLOCK.map((i) => i.id);
const ins = (id: number) => BLOCK[id - 1];
export const needs = (b: Ins, a: Ins) => b.ins.includes(a.out) || a.ins.includes(b.out) || a.out === b.out;

const START: Record<string, number> = { "[price]": 50, "[total]": 80, "[fee]": 0, "[points]": 7, qty: 3, rate: 2, one: 1 };
export interface Results { total: number; fee: number; points: number }
/** The numbers the order really computes. A register nobody has written yet holds 0. */
export function execute(order: number[]): Results {
  const m: Record<string, number> = { ...START };
  for (const { op, out, ins: [x, y] } of order.map(ins)) {
    const v = m[x] ?? 0;
    m[out] = op === "mul" ? v * m[y] : op === "add" ? v + m[y] : v;
  }
  return { total: m["[total]"], fee: m["[fee]"], points: m["[points]"] };
}
export const RIGHT = execute(SOURCE);

export type Cpu = "in" | "out";
export interface Timing { start: Record<number, number>; total: number; waits: number }
export function time(order: number[], cpu: Cpu): Timing {
  const list = order.map(ins), start: Record<number, number> = {}, finish: number[] = list.map(() => Infinity);
  // What an instruction waits for is what comes before it in this order.
  const ready = (k: number, now: number) => finish[k] === Infinity && list.slice(0, k).every((a, j) => !needs(list[k], a) || finish[j] <= now);
  let count = 0, now = 0;
  for (; count < list.length; now++) {
    const first = finish.indexOf(Infinity);
    const k = cpu === "in" ? (ready(first, now) ? first : -1) : list.findIndex((_, i) => ready(i, now));
    if (k < 0) continue;
    start[list[k].id] = now; finish[k] = now + CYCLES[list[k].op]; count++;
  }
  return { start, total: Math.max(...finish), waits: now - list.length };
}

/** List scheduling: the ready instruction with the longest chain ahead goes first. */
export function schedule(): number[] {
  const n = BLOCK.length, rank = new Array<number>(n).fill(0), finish = new Array<number>(n).fill(Infinity), out: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) if (needs(BLOCK[j], BLOCK[i])) rank[i] = Math.max(rank[i], rank[j]);
    rank[i] += CYCLES[BLOCK[i].op];
  }
  for (let now = 0; out.length < n; now++) {
    const ready = BLOCK.map((_, i) => i).filter((i) => finish[i] === Infinity && BLOCK.slice(0, i).every((a, j) => !needs(BLOCK[i], a) || finish[j] <= now));
    if (!ready.length) continue;
    const i = ready.reduce((a, b) => (rank[b] > rank[a] ? b : a));
    finish[i] = now + CYCLES[BLOCK[i].op]; out.push(BLOCK[i].id);
  }
  return out;
}
export const loadsFirst = () => [...SOURCE.filter((i) => ins(i).op === "load"), ...SOURCE.filter((i) => ins(i).op !== "load")];
export const CHAIN = 16;

export type GoalId = "wrong" | "better" | "best" | "ooo";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "wrong", text: "Find an order that gives a wrong result." },
  { id: "better", text: "Move instructions yourself and get below 22 cycles with everything right." },
  { id: "best", text: "Reach 16 cycles in order, with everything right." },
  { id: "ooo", text: "Run the source order on the out-of-order CPU." },
];
export interface Ran { order: number[]; cpu: Cpu; timing: Timing; got: Results; ok: boolean }
export interface State { order: number[]; held: number | null; moved: boolean; cpu: Cpu; ran: Ran | null; best: number | null; goals: Record<GoalId, boolean> }
export type Action =
  | { type: "press"; id: number } | { type: "end" } | { type: "preset"; which: "source" | "loads" | "compiler" }
  | { type: "cpu"; cpu: Cpu } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ order: SOURCE, held: null, moved: false, cpu: "in", ran: null, best: null, goals: { wrong: false, better: false, best: false, ooo: false } });
const same = (a: number[], b: number[]) => a.every((x, i) => x === b[i]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "press": {
      if (s.held === null) return { ...s, held: a.id };
      if (s.held === a.id) return { ...s, held: null };
      const rest = s.order.filter((x) => x !== s.held);
      rest.splice(rest.indexOf(a.id), 0, s.held);
      return { ...s, order: rest, held: null, moved: true, ran: null };
    }
    case "end": return s.held === null ? s : { ...s, order: [...s.order.filter((x) => x !== s.held), s.held], held: null, moved: true, ran: null };
    case "preset": return { ...s, order: a.which === "source" ? SOURCE : a.which === "loads" ? loadsFirst() : schedule(), held: null, moved: false, ran: null };
    case "cpu": return { ...s, cpu: a.cpu, ran: null };
    case "reset": return init();
    case "run": {
      const got = execute(s.order), timing = time(s.order, s.cpu), goals = { ...s.goals };
      const ok = got.total === RIGHT.total && got.fee === RIGHT.fee && got.points === RIGHT.points;
      if (!ok) goals.wrong = true;
      if (ok && s.moved && s.cpu === "in" && timing.total < 22) goals.better = true;
      if (ok && s.cpu === "in" && timing.total === CHAIN) goals.best = true;
      if (s.cpu === "out" && same(s.order, SOURCE)) goals.ooo = true;
      return { ...s, goals, ran: { order: s.order, cpu: s.cpu, timing, got, ok }, best: ok && s.cpu === "in" ? Math.min(s.best ?? Infinity, timing.total) : s.best };
    }
  }
}
