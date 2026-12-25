// ISA playground: run one loop as machine instructions and count how often it touches memory.
//
// Purpose. After this, the reader can answer: "Which lines of this assembly touch memory, and
// where does my variable live?" The same loop is shown with the running total in memory and in a
// register, for x86-64 and for ARM64. The version with more instructions touches memory less.
//
// The instructions are the ones Go 1.25 and rustc 1.90 use for this loop, laid out with an end
// pointer. An x86 `add [mem], reg` is one instruction that reads and writes memory. ARM64 needs a
// load, an add and a store for that. Plain state + a pure step function.

export type Place = "memory" | "register";
export type Isa = "x86" | "arm";
export type Prediction = "more" | "same" | "fewer";
export type ChallengeId = "both" | "rmw" | "arm";
type Reg = "total" | "tmp" | "tmp2" | "line" | "end" | "acct";

export const LINES = [{ price: 1200, qty: 2 }, { price: 350, qty: 4 }, { price: 80, qty: 10 }];
export const ACCT = 0x100, TOTAL = 0x110, FIRST = 0x200;
export const START_TOTAL = 1000;
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "both", text: "Finish the loop with the total in memory and with the total in a register, on the same CPU." },
  { id: "rmw", text: "Run an instruction that reads memory and writes it." },
  { id: "arm", text: "Finish the same version on both CPUs and compare the two counts." },
];

/** Register names per instruction set. The role is what the value means. */
export const NAMES: Record<Isa, Record<Reg, string>> = {
  x86: { acct: "rax", line: "rbx", end: "rcx", total: "rdx", tmp: "rsi", tmp2: "" },
  arm: { acct: "x0", line: "x1", end: "x2", total: "x5", tmp: "x3", tmp2: "x4" },
};
export const MEANS: Record<Reg, string> = { acct: "address of the account", line: "address of this line", end: "address after the last line", tmp: "price, then price × qty", tmp2: "qty", total: "running total" };

type Do =
  | { op: "load"; to: Reg; base: Reg; off: number }
  | { op: "mulmem"; to: Reg; base: Reg; off: number }
  | { op: "addmem"; base: Reg; off: number; from: Reg }
  | { op: "store"; from: Reg; base: Reg; off: number }
  | { op: "add"; to: Reg; from: Reg }
  | { op: "madd" }
  | { op: "next" } | { op: "cmp" } | { op: "loop" } | { op: "ret" };
export interface Line { label?: string; asm: string; means: string; do: Do }

export function program(isa: Isa, place: Place): Line[] {
  const x = isa === "x86";
  const load: Line = x
    ? { asm: "mov  rdx, [rax+16]", means: "total = acct.total", do: { op: "load", to: "total", base: "acct", off: 16 } }
    : { asm: "ldr  x5, [x0, #16]", means: "total = acct.total", do: { op: "load", to: "total", base: "acct", off: 16 } };
  const store: Line = { asm: x ? "mov  [rax+16], rdx" : "str  x5, [x0, #16]", means: "acct.total = total", do: { op: "store", from: "total", base: "acct", off: 16 } };
  const p: Line[] = place === "register" ? [load] : [];
  const top = p.length;
  if (x) {
    p.push(
      { asm: "mov  rsi, [rbx]", means: "line.price", do: { op: "load", to: "tmp", base: "line", off: 0 } },
      { asm: "imul rsi, [rbx+8]", means: "× line.qty", do: { op: "mulmem", to: "tmp", base: "line", off: 8 } },
      place === "register"
        ? { asm: "add  rdx, rsi", means: "total += …", do: { op: "add", to: "total", from: "tmp" } }
        : { asm: "add  [rax+16], rsi", means: "acct.total += …", do: { op: "addmem", base: "acct", off: 16, from: "tmp" } },
      { asm: "add  rbx, 16", means: "next line", do: { op: "next" } },
      { asm: "cmp  rbx, rcx", means: "at the end?", do: { op: "cmp" } },
      { asm: "jne  loop", means: "if not, again", do: { op: "loop" } },
    );
  } else {
    p.push(
      { asm: "ldr  x3, [x1]", means: "line.price", do: { op: "load", to: "tmp", base: "line", off: 0 } },
      { asm: "ldr  x4, [x1, #8]", means: "line.qty", do: { op: "load", to: "tmp2", base: "line", off: 8 } },
    );
    if (place === "memory") p.push(load);
    p.push({ asm: "madd x5, x3, x4, x5", means: "total += price × qty", do: { op: "madd" } });
    if (place === "memory") p.push(store);
    p.push(
      { asm: "add  x1, x1, #16", means: "next line", do: { op: "next" } },
      { asm: "cmp  x1, x2", means: "at the end?", do: { op: "cmp" } },
      { asm: "b.ne loop", means: "if not, again", do: { op: "loop" } },
    );
  }
  p[top] = { ...p[top], label: "loop" };
  if (place === "register") p.push(store);
  p.push({ asm: "ret", means: "return", do: { op: "ret" } });
  return p;
}

export interface Cpu {
  pc: number; last: number | null; regs: Partial<Record<Reg, number>>; total: number;
  equal: boolean; executed: number; loads: number; stores: number;
  /** Address read or written by the last instruction. */
  touched: { addr: number; how: "read" | "write" | "read and write" } | null;
  note: string; end: boolean;
}
export interface Run { isa: Isa; place: Place; executed: number; loads: number; stores: number; total: number }
export interface State { isa: Isa; place: Place; cpu: Cpu; runs: Run[]; prediction: Prediction | null; revealed: boolean; done: Record<ChallengeId, boolean> }
export type Action =
  | { type: "isa"; value: Isa } | { type: "place"; value: Place }
  | { type: "step" } | { type: "run" } | { type: "restart" }
  | { type: "predict"; value: Prediction } | { type: "reset" };

const boot = (): Cpu => ({
  pc: 0, last: null, regs: { acct: ACCT, line: FIRST, end: FIRST + 16 * LINES.length }, total: START_TOTAL,
  equal: false, executed: 0, loads: 0, stores: 0, touched: null, end: false,
  note: "Three values arrive in registers: where the account is, where the first line is and where the lines end.",
});
export const init = (): State => ({ isa: "x86", place: "memory", cpu: boot(), runs: [], prediction: null, revealed: false, done: { both: false, rmw: false, arm: false } });

export const hex = (n: number) => "0x" + n.toString(16);
export function read(c: Cpu, addr: number): number {
  if (addr === TOTAL) return c.total;
  const l = LINES[Math.floor((addr - FIRST) / 16)];
  if (!l) throw new Error(`no value at ${hex(addr)}`);
  return (addr - FIRST) % 16 === 0 ? l.price : l.qty;
}

export function exec(isa: Isa, p: Line[], c: Cpu): Cpu {
  if (c.end) return c;
  const d = p[c.pc].do;
  const n: Cpu = { ...c, pc: c.pc + 1, last: c.pc, executed: c.executed + 1, touched: null, regs: { ...c.regs } };
  const nm = NAMES[isa];
  const r = (k: Reg) => c.regs[k] ?? 0;
  const from = (b: Reg, off: number) => `${nm[b]} holds ${hex(r(b))}${off ? `, plus ${off} is ${hex(r(b) + off)}` : ""}`;
  switch (d.op) {
    case "load": {
      const a = r(d.base) + d.off; const v = read(c, a);
      n.regs[d.to] = v; n.loads++; n.touched = { addr: a, how: "read" };
      n.note = `Brackets mean memory. ${from(d.base, d.off)}. It reads ${v} from there into ${nm[d.to]}.`; return n;
    }
    case "mulmem": {
      const a = r(d.base) + d.off; const v = read(c, a);
      n.regs[d.to] = r(d.to) * v; n.loads++; n.touched = { addr: a, how: "read" };
      n.note = `One instruction, two jobs. It reads ${v} from ${hex(a)} and multiplies: ${r(d.to)} × ${v} = ${n.regs[d.to]}.`; return n;
    }
    case "addmem": {
      const a = r(d.base) + d.off;
      n.total = c.total + r(d.from); n.loads++; n.stores++; n.touched = { addr: a, how: "read and write" };
      n.note = `It reads ${c.total} from ${hex(a)}, adds ${r(d.from)} and writes ${n.total} back. One line of code, two trips to memory.`; return n;
    }
    case "store": {
      const a = r(d.base) + d.off;
      n.total = r(d.from); n.stores++; n.touched = { addr: a, how: "write" };
      n.note = `Writes ${r(d.from)} from ${nm[d.from]} to memory at ${hex(a)}.`; return n;
    }
    case "add": n.regs[d.to] = r(d.to) + r(d.from); n.note = `${r(d.to)} + ${r(d.from)} = ${n.regs[d.to]}. No brackets, so memory is not involved.`; return n;
    case "madd": n.regs.total = r("total") + r("tmp") * r("tmp2"); n.note = `${r("tmp")} × ${r("tmp2")} + ${r("total")} = ${n.regs.total}, all in registers.`; return n;
    case "next": n.regs.line = r("line") + 16; n.note = `A line is 16 bytes, so the next one is at ${hex(n.regs.line)}.`; return n;
    case "cmp": n.equal = r("line") === r("end"); n.note = `Compares ${hex(r("line"))} with ${hex(r("end"))}: ${n.equal ? "equal" : "not equal"}.`; return n;
    case "loop":
      if (!c.equal) n.pc = p.findIndex((l) => l.label === "loop");
      n.note = c.equal ? "Equal, so it does not jump. The loop is over." : "Not equal, so it jumps back to loop."; return n;
    case "ret": return { ...n, pc: c.pc, end: true, note: `Returns. The account's total in memory is ${c.total}.` };
  }
}

export const runOf = (s: State, isa: Isa, place: Place) => s.runs.find((r) => r.isa === isa && r.place === place);

function advance(s: State): State {
  if (s.cpu.end) return s;
  const cpu = exec(s.isa, program(s.isa, s.place), s.cpu);
  const done = { ...s.done, rmw: s.done.rmw || cpu.touched?.how === "read and write" };
  if (!cpu.end) return { ...s, cpu, done };
  const r: Run = { isa: s.isa, place: s.place, executed: cpu.executed, loads: cpu.loads, stores: cpu.stores, total: cpu.total };
  const t = { ...s, cpu, runs: [...s.runs.filter((x) => x.isa !== r.isa || x.place !== r.place), r] };
  const has = (i: Isa, p: Place) => !!runOf(t, i, p);
  done.both ||= (["x86", "arm"] as Isa[]).some((i) => has(i, "memory") && has(i, "register"));
  done.arm ||= (["memory", "register"] as Place[]).some((p) => has("x86", p) && has("arm", p));
  return { ...t, done, revealed: s.revealed || (has("x86", "memory") && has("x86", "register")) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "isa": return { ...s, isa: a.value, cpu: boot() };
    case "place": return { ...s, place: a.value, cpu: boot() };
    case "restart": return { ...s, cpu: boot() };
    case "step": return advance(s);
    case "run": { let t = s; while (!t.cpu.end) t = advance(t); return t; }
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** Memory accesses for n lines: two per line for the data, and the total each time or twice. */
export const accesses = (place: Place, n: number) => (place === "memory" ? 4 * n : 2 * n + 2);
export const fmt = (n: number) => n.toLocaleString("en-US");
