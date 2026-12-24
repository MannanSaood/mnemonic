// Beat the chain: hash eight bytes on a CPU that starts whatever is ready.
//
// After this, the reader can answer: why does a wider CPU not speed up some loops, and how can the
// same number of instructions finish in less than half the time?
//
// Both programs compute h = h * 31 + byte over eight bytes, exactly, in 32-bit wrap-around arithmetic.
//   chain:   for each byte: load, multiply h, add the byte. Every step needs the h before it.
//   grouped: four bytes are combined on their own, then h is multiplied once by 31^4.
// Both have 24 instructions. Only the arrows between them differ.
// The CPU: each cycle, up to `width` new instructions enter the window in program order, and up to
// `width` instructions whose inputs are ready start, oldest first. An instruction leaves the window
// when it and all earlier ones are finished (in-order retirement).
// Latencies: load 4, multiply 3, add 1. Simplifications: any slot can start any instruction, no loop
// counter, every load hits the first-level cache.
// Plain state + a pure step function, so it can be tested without a browser.

export type Op = "load" | "mul" | "add";
export type Code = "chain" | "grouped";
export type Width = 2 | 4 | 8;
export type Window = 6 | 64;
export const LATENCY: Record<Op, number> = { load: 4, mul: 3, add: 1 };
export const BYTES = [104, 101, 97, 100, 98, 111, 100, 121];

export interface Instr { op: Op; text: string; deps: number[]; value: number }

/** Build a program, computing each value as we go so the tests can compare the results. */
export function program(code: Code): Instr[] {
  const p: Instr[] = [];
  const val = (i: number) => (i < 0 ? 0 : p[i].value);
  const push = (op: Op, text: string, deps: number[], value: number) => {
    p.push({ op, text, deps: deps.filter((d) => d >= 0), value: value >>> 0 });
    return p.length - 1;
  };
  const load = (k: number) => push("load", `load byte ${k}`, [], BYTES[k]);
  let h = -1; // -1 is the start value 0, ready from the beginning
  if (code === "chain") {
    BYTES.forEach((_, k) => {
      const b = load(k);
      const m = push("mul", "h × 31", [h], Math.imul(val(h), 31));
      h = push("add", `h + byte ${k}`, [m, b], val(m) + val(b));
    });
    return p;
  }
  for (let g = 0; g < BYTES.length; g += 4) {
    const b = [0, 1, 2, 3].map((k) => load(g + k));
    const x = push("mul", `byte ${g} × 31³`, [b[0]], Math.imul(val(b[0]), 29791));
    const y = push("mul", `byte ${g + 1} × 31²`, [b[1]], Math.imul(val(b[1]), 961));
    const z = push("mul", `byte ${g + 2} × 31`, [b[2]], Math.imul(val(b[2]), 31));
    const l = push("add", "first two", [x, y], val(x) + val(y));
    const r = push("add", "last two", [z, b[3]], val(z) + val(b[3]));
    const part = push("add", "all four", [l, r], val(l) + val(r));
    const m = push("mul", "h × 31⁴", [h], Math.imul(val(h), 923521));
    h = push("add", "h + all four", [m, part], val(m) + val(part));
  }
  return p;
}

export interface Run {
  prog: Instr[];
  start: number[];
  /** Cycle after which the result is available. */
  finish: number[];
  slot: number[];
  cycles: number;
  critical: Set<number>;
  hash: number;
  /** Share of the start slots that were used. */
  used: number;
}

export function simulate(code: Code, width: Width, window: Window): Run {
  const prog = program(code), n = prog.length;
  const start = Array<number>(n).fill(-1), finish = Array<number>(n).fill(Infinity), slot = Array<number>(n).fill(0);
  let entered = 0, retired = 0;
  for (let cycle = 0; retired < n; cycle++) {
    while (retired < entered && finish[retired] <= cycle) retired++;
    for (let k = 0; k < width && entered < n && entered - retired < window; k++) entered++;
    let used = 0;
    for (let i = retired; i < entered && used < width; i++) {
      if (start[i] >= 0 || !prog[i].deps.every((d) => finish[d] <= cycle)) continue;
      start[i] = cycle;
      finish[i] = cycle + LATENCY[prog[i].op];
      slot[i] = used++;
    }
  }
  const cycles = Math.max(...finish);
  const critical = new Set<number>();
  for (let i: number | undefined = finish.indexOf(cycles); i !== undefined;) {
    critical.add(i);
    i = prog[i].deps.slice().sort((a, b) => finish[b] - finish[a])[0];
  }
  return { prog, start, finish, slot, cycles, critical, hash: prog[n - 1].value, used: n / (cycles * width) };
}

/** The longest chain of dependent steps, in cycles. No CPU can be faster than this. */
export function longestChain(code: Code): number {
  const done: number[] = [];
  program(code).forEach((p) => done.push(Math.max(0, ...p.deps.map((d) => done[d])) + LATENCY[p.op]));
  return Math.max(...done);
}

export interface Setup { code: Code; width: Width; window: Window }
export const key = (s: Setup) => `${s.code}-${s.width}-${s.window}`;
export interface State extends Setup {
  prediction: string | null;
  selected: number | null;
  /** Cycles of every machine and program the reader has tried. */
  tried: Record<string, number>;
}
export type Action =
  | { type: "code"; value: Code }
  | { type: "width"; value: Width }
  | { type: "window"; value: Window }
  | { type: "select"; index: number }
  | { type: "predict"; value: string }
  | { type: "reset" };

const note = (s: State): State => ({ ...s, selected: null, tried: { ...s.tried, [key(s)]: simulate(s.code, s.width, s.window).cycles } });
export const init = (): State => note({ code: "chain", width: 4, window: 64, prediction: null, selected: null, tried: {} });

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "code": return note({ ...st, code: a.value });
    case "width": return note({ ...st, width: a.value });
    case "window": return note({ ...st, window: a.value });
    case "select": return a.index < 0 || a.index >= program(st.code).length ? st : { ...st, selected: st.selected === a.index ? null : a.index };
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}
