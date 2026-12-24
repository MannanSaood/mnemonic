// Fill the wait: nine instructions, a five-stage pipeline, and buttons that move an instruction
// up or down. The chart shows every cycle in which a stage has nothing to do.
//
// After this, the reader can answer: why does an instruction wait for the one before it, what can
// forwarding not fix, and how does a different order of the same instructions remove the wait?
//
// The program adds a 5-cent fee to three amounts: load, add, store, three times. The pipeline is
// the textbook one: fetch (IF), decode and read registers (ID), execute (EX), memory (MEM) and
// write back (WB), one instruction per stage, in order.
//   Without forwarding a value can be read in ID in the same cycle its producer is in WB.
//   With forwarding it goes straight to EX: from an add one cycle after its EX, from a load one
//   cycle after its MEM, so a load followed at once by its user still costs one bubble.
// A stalled instruction waits in ID and the one behind it waits in IF. The model also computes
// the stored values, so an order that breaks the program shows a wrong result.
// Simplifications: every memory access takes one cycle, no branches, one instruction per cycle.
// Plain state + a pure step function, so it can be tested without a browser.

export type Op = "load" | "add" | "store";
export interface Instr { id: number; op: Op; item: number }
export type Prediction = "16" | "14" | "13";
export type Cell = "IF" | "ID" | "EX" | "MEM" | "WB" | "wait" | "";

export const INPUT = [1200, 850, 4300];
export const FEE = 5;
export const PROGRAM: Instr[] = INPUT.flatMap((_, item) =>
  (["load", "add", "store"] as Op[]).map((op, k) => ({ id: item * 3 + k, op, item })));
export const AS_WRITTEN = PROGRAM.map((p) => p.id);
/** The fewest cycles nine instructions can take in five stages. */
export const IDEAL = PROGRAM.length + 4;

export const text = (p: Instr) =>
  p.op === "load" ? `load r${p.item + 1}, in[${p.item}]`
    : p.op === "add" ? `add r${p.item + 1}, r${p.item + 1}, ${FEE}`
      : `store r${p.item + 1}, out[${p.item}]`;

export interface Row { instr: Instr; cells: Cell[]; waits: number; reason: string | null }
export interface Chart { rows: Row[]; cycles: number; bubbles: number; out: number[]; correct: boolean }

export function simulate(order: number[], forwarding: boolean): Chart {
  const prog = order.map((id) => PROGRAM[id]);
  /** For each instruction: the cycle it enters ID and the cycle it leaves ID. */
  const enter: number[] = [], leave: number[] = [];
  const reasons: (string | null)[] = [];
  const writer = new Map<number, number>();
  prog.forEach((p, i) => {
    enter[i] = i === 0 ? 2 : leave[i - 1] + 1;
    leave[i] = enter[i];
    reasons[i] = null;
    const w = p.op === "load" ? undefined : writer.get(p.item);
    if (w !== undefined) {
      const ready = leave[w] + (forwarding ? (prog[w].op === "load" ? 2 : 1) : 3);
      if (ready > leave[i]) { leave[i] = ready; reasons[i] = `r${p.item + 1} from "${text(prog[w])}"`; }
    }
    if (p.op !== "store") writer.set(p.item, i);
  });
  const cycles = leave[leave.length - 1] + 3;
  const rows = prog.map((instr, i): Row => {
    const cells: Cell[] = Array<Cell>(cycles).fill("");
    const put = (cycle: number, c: Cell) => { cells[cycle - 1] = c; };
    const fetched = i === 0 ? 1 : enter[i - 1];
    put(fetched, "IF");
    for (let c = fetched + 1; c < enter[i]; c++) put(c, "wait");
    put(enter[i], "ID");
    for (let c = enter[i] + 1; c <= leave[i]; c++) put(c, "wait");
    put(leave[i] + 1, "EX"); put(leave[i] + 2, "MEM"); put(leave[i] + 3, "WB");
    return { instr, cells, waits: leave[i] - enter[i], reason: reasons[i] };
  });

  const regs = [0, 0, 0], out = [0, 0, 0];
  for (const p of prog) {
    if (p.op === "load") regs[p.item] = INPUT[p.item];
    else if (p.op === "add") regs[p.item] += FEE;
    else out[p.item] = regs[p.item];
  }
  return { rows, cycles, bubbles: cycles - IDEAL, out, correct: out.every((v, i) => v === INPUT[i] + FEE) };
}

export interface Trial { cycles: number; forwarding: boolean; order: number[] }
export interface State {
  order: number[];
  forwarding: boolean;
  prediction: Prediction | null;
  /** Slowest and fastest correct programs seen so far. */
  worst: Trial;
  best: Trial;
}
export type Action =
  | { type: "move"; index: number; by: -1 | 1 }
  | { type: "forwarding"; value: boolean }
  | { type: "asWritten" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const trial = (order: number[], forwarding: boolean): Trial => ({ cycles: simulate(order, forwarding).cycles, forwarding, order });

export const init = (): State => {
  const t = trial(AS_WRITTEN, true);
  return { order: AS_WRITTEN, forwarding: true, prediction: null, worst: t, best: t };
};

function record(st: State): State {
  if (!simulate(st.order, st.forwarding).correct) return st;
  const t = trial(st.order, st.forwarding);
  return { ...st, worst: t.cycles > st.worst.cycles ? t : st.worst, best: t.cycles < st.best.cycles ? t : st.best };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "move": {
      const to = a.index + a.by;
      if (a.index < 0 || a.index >= st.order.length || to < 0 || to >= st.order.length) return st;
      const order = st.order.slice();
      [order[a.index], order[to]] = [order[to], order[a.index]];
      return record({ ...st, order });
    }
    case "forwarding": return record({ ...st, forwarding: a.value });
    case "asWritten": return record({ ...st, order: AS_WRITTEN });
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

/** The reader has removed every bubble and kept the program correct. */
export const solved = (st: State) => st.best.cycles === IDEAL;
