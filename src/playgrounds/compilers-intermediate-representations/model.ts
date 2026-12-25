// Intermediate-representation playground: small rule languages on one side, machines on the
// other, and two ways to connect them.
//
// Purpose. After this, the reader can answer: "What does a form in the middle buy, and when does
// it start to pay?" A new machine costs one back end instead of one translator per language, the
// first pair costs more, and a pass over the small named steps is written once for every pair.
//
// The parts are real: a formula is lowered to steps with one operation each, three back ends
// print code for the steps, and each machine's code is run here by a small emulator. One
// simplification: every name has a place in memory. A real back end keeps names in registers.

export type Expr = string | number | { op: Op; l: Expr; r: Expr };
export type Op = "+" | "-" | "*";
export type LangId = "price" | "alert" | "payout" | "quota";
export type MachineId = "wasm" | "x86" | "arm" | "riscv";
const e = (l: Expr, op: Op, r: Expr): Expr => ({ op, l, r });

export interface Lang { id: LangId; name: string; source: string; tree: Expr; inputs: Record<string, number> }
export const LANGS: Lang[] = [
  { id: "price", name: "Price rules", source: "(price + tax) * qty - (price + tax) * free", inputs: { price: 1000, tax: 200, qty: 5, free: 1 },
    tree: e(e(e("price", "+", "tax"), "*", "qty"), "-", e(e("price", "+", "tax"), "*", "free")) },
  { id: "alert", name: "Alert rules", source: "(errors + timeouts) * 100 - requests * limit", inputs: { errors: 30, timeouts: 12, requests: 800, limit: 5 },
    tree: e(e(e("errors", "+", "timeouts"), "*", 100), "-", e("requests", "*", "limit")) },
  { id: "payout", name: "Payout rules", source: "(sales - refunds) * 100 - (sales - refunds) * fee", inputs: { sales: 9000, refunds: 1000, fee: 3 },
    tree: e(e(e("sales", "-", "refunds"), "*", 100), "-", e(e("sales", "-", "refunds"), "*", "fee")) },
  { id: "quota", name: "Quota rules", source: "used * 100 - quota * warn", inputs: { used: 940, quota: 1000, warn: 90 },
    tree: e(e("used", "*", 100), "-", e("quota", "*", "warn")) },
];
export const MACHINES: { id: MachineId; name: string }[] = [
  { id: "wasm", name: "Wasm" }, { id: "x86", name: "x86-64" }, { id: "arm", name: "ARM64" }, { id: "riscv", name: "RISC-V" },
];

/* ---------------- the form in the middle ---------------- */
export type Operand = string | number;
export interface Step { name: string; op: Op; a: Operand; b: Operand }

/** A nested formula becomes a list of steps with one operation each. Every result gets a name. */
export function lower(tree: Expr): Step[] {
  const steps: Step[] = [];
  const walk = (x: Expr): Operand => {
    if (typeof x !== "object") return x;
    const a = walk(x.l), b = walk(x.r), name = `t${steps.length + 1}`;
    steps.push({ name, op: x.op, a, b });
    return name;
  };
  walk(tree);
  return steps;
}

/** The step above that computes the same thing, if there is one. */
export const twin = (steps: Step[], i: number) => steps.slice(0, i).find((s) => s.op === steps[i].op && s.a === steps[i].a && s.b === steps[i].b);

/** The pass: a step that repeats one above is dropped, and its readers use the first one. */
export function reuse(steps: Step[]): Step[] {
  const out: Step[] = [], now = new Map<Operand, Operand>();
  for (const s of steps) {
    const next = { ...s, a: now.get(s.a) ?? s.a, b: now.get(s.b) ?? s.b };
    const same = twin([...out, next], out.length);
    if (same) now.set(s.name, same.name); else out.push(next);
  }
  return out;
}

/* ---------------- one back end per machine ---------------- */
const WORD: Record<MachineId, Record<Op, string>> = {
  wasm: { "+": "i64.add", "-": "i64.sub", "*": "i64.mul" }, x86: { "+": "add", "-": "sub", "*": "imul" },
  arm: { "+": "add", "-": "sub", "*": "mul" }, riscv: { "+": "add", "-": "sub", "*": "mul" },
};
const num = (x: Operand) => typeof x === "number";
const BACK: Record<MachineId, (s: Step) => string[]> = {
  wasm: (s) => [...[s.a, s.b].map((x) => num(x) ? `i64.const ${x}` : `local.get $${x}`), WORD.wasm[s.op], `local.set $${s.name}`],
  x86: (s) => {
    const at = (x: Operand) => num(x) ? `${x}` : `[rsp+${x}]`;
    return [`mov rax, ${at(s.a)}`, `${WORD.x86[s.op]} rax, ${at(s.b)}`, `mov [rsp+${s.name}], rax`];
  },
  arm: (s) => {
    const load = (r: string, x: Operand) => num(x) ? `mov ${r}, #${x}` : `ldr ${r}, [sp, #${x}]`;
    return [load("x0", s.a), load("x1", s.b), `${WORD.arm[s.op]} x0, x0, x1`, `str x0, [sp, #${s.name}]`];
  },
  riscv: (s) => {
    const load = (r: string, x: Operand) => num(x) ? `li ${r}, ${x}` : `ld ${r}, ${x}(sp)`;
    return [load("a0", s.a), load("a1", s.b), `${WORD.riscv[s.op]} a0, a0, a1`, `sd a0, ${s.name}(sp)`];
  },
};
export const emit = (steps: Step[], m: MachineId): string[] => steps.flatMap(BACK[m]);

/** Runs the printed code. It knows nothing about the steps, so it checks the back end. */
export function run(code: string[], m: MachineId, inputs: Record<string, number>): number {
  const mem: Record<string, number> = { ...inputs }, reg: Record<string, number> = {}, stack: number[] = [];
  const math: Record<string, (a: number, b: number) => number> = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, imul: (a, b) => a * b };
  let last = NaN;
  const read = (name: string) => { if (!(name in mem)) throw new Error(`nothing at ${name}`); return mem[name]; };
  const store = (name: string, v: number) => { mem[name] = last = v; };
  for (const line of code) {
    const [word, ...rest] = line.split(" "), args = rest.join(" ").split(", ");
    if (m === "wasm") {
      if (word === "local.get") stack.push(read(args[0].slice(1)));
      else if (word === "i64.const") stack.push(Number(args[0]));
      else if (word === "local.set") store(args[0].slice(1), stack.pop()!);
      else { const b = stack.pop()!, a = stack.pop()!; stack.push(math[word.slice(4)](a, b)); }
    } else if (m === "x86") {
      const value = (x: string) => x.startsWith("[") ? read(x.slice(5, -1)) : x in reg ? reg[x] : Number(x);
      if (word !== "mov") reg[args[0]] = math[word](reg[args[0]], value(args[1]));
      else if (args[0].startsWith("[")) store(args[0].slice(5, -1), reg[args[1]]);
      else reg[args[0]] = value(args[1]);
    } else {
      const place = m === "arm" ? args.at(-1)!.slice(1, -1) : args[1].replace("(sp)", "");
      if (word === "ldr" || word === "ld") reg[args[0]] = read(place);
      else if (word === "str" || word === "sd") store(place, reg[args[0]]);
      else if (word === "mov" || word === "li") reg[args[0]] = Number(args[1].replace("#", ""));
      else reg[args[0]] = math[word](reg[args[1]], reg[args[2]]);
    }
  }
  return last;
}

export const stepsOf = (l: LangId, pass: boolean) => { const s = lower(LANGS.find((x) => x.id === l)!.tree); return pass ? reuse(s) : s; };
export const answer = (l: LangId, m: MachineId, pass: boolean) => run(emit(stepsOf(l, pass), m), m, LANGS.find((x) => x.id === l)!.inputs);

/* ---------------- playground state ---------------- */
export type Goal = "machine" | "repeat" | "first";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "machine", text: "Bring RISC-V to every language, both ways" },
  { id: "repeat", text: "Find the step that repeats work" },
  { id: "first", text: "Start from nothing and get one pair working both ways" },
];
export interface State {
  langs: number; machines: number;
  pairs: string[]; fronts: LangId[]; backs: MachineId[];
  /** pieces written since the last arrival */
  direct: number; middle: number;
  lang: LangId; machine: MachineId;
  pass: boolean; empty: boolean; note: string | null; arrived: "machine" | "language" | null;
  goals: Record<Goal, boolean>;
}
export type Action =
  | { type: "pair"; l: LangId; m: MachineId } | { type: "front"; l: LangId } | { type: "back"; m: MachineId }
  | { type: "show"; l: LangId; m: MachineId } | { type: "step"; i: number } | { type: "undoPass" }
  | { type: "machine" } | { type: "language" } | { type: "empty" } | { type: "reset" };

const ids = <T extends string>(xs: { id: T }[], n: number) => xs.slice(0, n).map((x) => x.id);
export const pairId = (l: LangId, m: MachineId) => `${l}>${m}`;
export function init(): State {
  const fronts = ids(LANGS, 3), backs = ids(MACHINES, 3);
  return {
    langs: 3, machines: 3, fronts, backs, pairs: fronts.flatMap((l) => backs.map((m) => pairId(l, m))),
    direct: 0, middle: 0, lang: "price", machine: "x86", pass: false, empty: false, note: null, arrived: null,
    goals: { machine: false, repeat: false, first: false },
  };
}
export const worksDirect = (s: State) => s.pairs.length;
export const worksMiddle = (s: State) => s.fronts.length * s.backs.length;
export const wanted = (s: State) => s.langs * s.machines;

/** Instructions over all pairs that exist, without and with the pass. */
export const instructions = (s: State, pass: boolean) =>
  s.fronts.reduce((n, l) => n + s.backs.reduce((k, m) => k + emit(stepsOf(l, pass), m).length, 0), 0);

function check(s: State): State {
  const goals = { ...s.goals };
  if (s.machines === 4 && !s.empty && worksDirect(s) === wanted(s) && worksMiddle(s) === wanted(s)) goals.machine = true;
  if (s.empty && worksDirect(s) > 0 && worksMiddle(s) > 0) goals.first = true;
  return { ...s, goals };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "pair": {
      const id = pairId(a.l, a.m);
      if (s.pairs.includes(id)) return step(s, { ...a, type: "show" });
      return check({ ...s, pairs: [...s.pairs, id], direct: s.direct + 1, lang: a.l, machine: a.m, note: null });
    }
    case "front": return s.fronts.includes(a.l) ? s : check({ ...s, fronts: [...s.fronts, a.l], middle: s.middle + 1 });
    case "back": return s.backs.includes(a.m) ? s : check({ ...s, backs: [...s.backs, a.m], middle: s.middle + 1 });
    case "show": return { ...s, lang: a.l, machine: a.m, note: null };
    case "step": {
      if (s.pass) return s;
      const steps = stepsOf(s.lang, false), it = steps[a.i], same = twin(steps, a.i);
      if (same) return { ...s, pass: true, note: `${it.name} computes the same as ${same.name}. The pass drops it, and its readers use ${same.name}.`, goals: { ...s.goals, repeat: true } };
      const later = steps.find((x, i) => i > a.i && twin(steps, i)?.name === it.name);
      return { ...s, note: later ? `${it.name} is the first of the two. Keep it, and drop the later one.` : `No step above ${it.name} computes ${it.a} ${it.op} ${it.b}.` };
    }
    case "undoPass": return { ...s, pass: false, note: null };
    case "machine": return s.machines === 4 ? s : { ...s, machines: 4, direct: 0, middle: 0, arrived: "machine" };
    case "language": return s.langs === 4 ? s : { ...s, langs: 4, direct: 0, middle: 0, arrived: "language" };
    case "empty": return { ...init(), pairs: [], fronts: [], backs: [], empty: true, goals: s.goals };
    case "reset": return init();
  }
}
