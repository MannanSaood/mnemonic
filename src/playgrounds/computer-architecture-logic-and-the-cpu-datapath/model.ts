// Datapath playground: one set of boxes, four switches, one clock.
//
// After this, the reader can answer: how does the same hardware run an add, a load, a store and a
// branch, and what limits its clock? (Each instruction sets a few switches. One tick has to be long
// enough for the slowest path, the load's, so every faster instruction waits for the tick.)
//
// The machine finishes one instruction in each tick. Its delays are invented and in a realistic
// proportion. Plain state + a pure step function.

export type Op = "add" | "load" | "store" | "branch";
export interface Switches {
  /** second input of the ALU */
  input: "register" | "constant";
  memory: "read" | "write";
  /** what goes into the register at the tick */
  save: "alu" | "memory" | "nothing";
  next: "plus4" | "target";
}
export interface Instr { op: Op; text: string; means: string; /** the number in the instruction's own bits */ constant: number; right: Switches; count: number }

export const REGS = { x1: 100, x2: 7, x3: 7 };
export const PC = 40;
const MEMORY: Record<number, number> = { 108: 42 };

export const INSTRS: Instr[] = [
  { op: "add", text: "add x5, x2, x3", means: "x5 = x2 + x3", constant: 3, count: 6, right: { input: "register", memory: "read", save: "alu", next: "plus4" } },
  { op: "load", text: "load x5, 8(x1)", means: "x5 = memory[x1 + 8]", constant: 8, count: 2, right: { input: "constant", memory: "read", save: "memory", next: "plus4" } },
  { op: "store", text: "store x2, 8(x1)", means: "memory[x1 + 8] = x2", constant: 8, count: 1, right: { input: "constant", memory: "write", save: "nothing", next: "plus4" } },
  { op: "branch", text: "beq x2, x3, +16", means: "if x2 = x3, go to PC + 16", constant: 16, count: 1, right: { input: "register", memory: "read", save: "nothing", next: "target" } },
];
export const instr = (op: Op) => INSTRS.find((i) => i.op === op)!;

export interface Outcome { a: number; b: number; alu: number; found: number; x5: number | null; stored: { at: number; value: number } | null; pc: number }
/** What the boxes do in one tick, whatever the switches say. */
export function run(i: Instr, s: Switches): Outcome {
  const a = i.op === "load" || i.op === "store" ? REGS.x1 : REGS.x2;
  const second = i.op === "store" ? REGS.x2 : REGS.x3;
  const b = s.input === "register" ? second : i.constant;
  const alu = i.op === "branch" ? a - b : a + b;
  const found = MEMORY[alu] ?? 0;
  return {
    a, b, alu, found,
    x5: s.save === "alu" ? alu : s.save === "memory" ? found : null,
    stored: s.memory === "write" ? { at: alu, value: second } : null,
    pc: s.next === "target" && alu === 0 ? PC + i.constant : PC + 4,
  };
}

export const SWITCH_NAMES: (keyof Switches)[] = ["input", "memory", "save", "next"];
export const wrong = (i: Instr, s: Switches) => SWITCH_NAMES.filter((k) => s[k] !== i.right[k]);

/** One line on what this setting did, for the first switch that is wrong. */
export function explain(i: Instr, s: Switches): string {
  const o = run(i, s), bad = wrong(i, s)[0];
  if (!bad) {
    if (i.op === "add") return "Right. The registers give 7 and 7, the ALU adds them, and x5 gets 14.";
    if (i.op === "load") return "Right. The ALU works out the address 108, the memory gives 42, and x5 gets it.";
    if (i.op === "store") return "Right. The ALU works out the address 108, and the 7 from x2 is written there. No register changes.";
    return "Right. The ALU subtracts and gets 0, so the two are equal, and the next instruction is the one at 56.";
  }
  if (bad === "input") {
    if (i.op === "add") return `The ALU got the ${i.constant} from the instruction's own bits and made ${o.alu}. An add needs both registers.`;
    if (i.op === "branch") return `The ALU compared x2 with ${i.constant}. A branch compares two registers.`;
    return `The ALU added a register and got the address ${o.alu}. The 8 is in the instruction, so the second input has to be the constant.`;
  }
  if (bad === "memory") return i.op === "store" ? "Address 108 is right, and nothing was written. A store has to write." : `Something was written to address ${o.alu}. Only a store may change the memory.`;
  if (bad === "save") {
    if (i.op === "add") return s.save === "memory" ? `x5 got whatever the memory holds at address ${o.alu}. The sum itself is at the ALU.` : "The ALU made 14, and nobody saved it.";
    if (i.op === "load") return s.save === "alu" ? "x5 got 108. That is the address. The value is what the memory holds there." : "The memory gave 42, and nobody saved it.";
    return "This changed x5. A store and a branch leave the registers alone.";
  }
  return i.op === "branch" ? "The ALU found that both are equal, and the program went on at 44 all the same." : `It works by luck. If the ALU's result were 0, the program would jump. Only a branch may do that.`;
}

/* ------------------------------------------------------------------ the clock */
export type Part = "fetch" | "read" | "alu" | "memory" | "save";
export const DELAY: Record<Part, number> = { fetch: 25, read: 15, alu: 20, memory: 25, save: 10 };
export const PARTS: Record<Op, Part[]> = {
  add: ["fetch", "read", "alu", "save"],
  load: ["fetch", "read", "alu", "memory", "save"],
  store: ["fetch", "read", "alu", "memory"],
  branch: ["fetch", "read", "alu"],
};
export const need = (op: Op) => PARTS[op].reduce((t, p) => t + DELAY[p], 0);
export const SLOWEST = Math.max(...INSTRS.map((i) => need(i.op)));
export const PROGRAM = INSTRS.reduce((t, i) => t + i.count, 0);
/** time in which the boxes really work, over the whole program */
export const BUSY = INSTRS.reduce((t, i) => t + i.count * need(i.op), 0);
export const CLOCK = { min: 50, max: 120, step: 5 };
export const late = (clock: number) => INSTRS.filter((i) => need(i.op) > clock).map((i) => i.op);
/** Cut after every box: one tick is the slowest box plus the time to save what is on the wires. */
export const LATCH = 2;
export const CUT_TICK = Math.max(...Object.values(DELAY)) + LATCH;
export const STAGES = 5;
/** the whole program with one instruction started in every tick, if none has to wait */
export const CUT_TOTAL = (STAGES + PROGRAM - 1) * CUT_TICK;

/* ------------------------------------------------------------------ the drawing */
export interface Box { x: number; y: number; w: number; h: number }
export type BoxId = "next" | "pc" | "fetch" | "regs" | "input" | "alu" | "memory" | "save";
export const VIEW = { w: 352, h: 392 };
export const BOXES: Record<BoxId, Box> = {
  next: { x: 10, y: 10, w: 84, h: 34 },
  pc: { x: 10, y: 66, w: 84, h: 34 },
  fetch: { x: 124, y: 66, w: 140, h: 34 },
  regs: { x: 124, y: 140, w: 140, h: 40 },
  input: { x: 234, y: 212, w: 92, h: 34 },
  alu: { x: 124, y: 270, w: 100, h: 40 },
  memory: { x: 124, y: 346, w: 110, h: 38 },
  save: { x: 8, y: 320, w: 84, h: 34 },
};
export interface Wire { from: BoxId; to: BoxId; points: [number, number][]; on: (s: Switches) => boolean }
const always = () => true;
export const WIRES: Wire[] = [
  { from: "next", to: "pc", points: [[52, 44], [52, 66]], on: always },
  { from: "pc", to: "fetch", points: [[94, 83], [124, 83]], on: always },
  { from: "fetch", to: "regs", points: [[170, 100], [170, 140]], on: always },
  { from: "fetch", to: "input", points: [[264, 83], [306, 83], [306, 212]], on: (s) => s.input === "constant" },
  { from: "regs", to: "alu", points: [[150, 180], [150, 270]], on: always },
  { from: "regs", to: "input", points: [[250, 180], [250, 212]], on: (s) => s.input === "register" },
  { from: "input", to: "alu", points: [[280, 246], [280, 290], [224, 290]], on: always },
  { from: "regs", to: "memory", points: [[264, 160], [344, 160], [344, 365], [234, 365]], on: (s) => s.memory === "write" },
  { from: "alu", to: "memory", points: [[174, 310], [174, 346]], on: (s) => s.memory === "write" || s.save === "memory" },
  { from: "alu", to: "save", points: [[124, 300], [50, 300], [50, 320]], on: (s) => s.save === "alu" },
  { from: "memory", to: "save", points: [[124, 370], [70, 370], [70, 354]], on: (s) => s.save === "memory" },
  { from: "save", to: "regs", points: [[20, 320], [20, 160], [124, 160]], on: (s) => s.save !== "nothing" },
  { from: "alu", to: "next", points: [[124, 280], [108, 280], [108, 27], [94, 27]], on: (s) => s.next === "target" },
];
/** Title and current value of each box. */
export function labels(i: Instr, s: Switches): Record<BoxId, [string, string]> {
  const o = run(i, s);
  return {
    next: ["Next PC", s.next === "target" ? `+${i.constant} if 0` : "+4"],
    pc: ["PC", String(PC)],
    fetch: ["Instructions", i.text],
    regs: ["Registers", "x1=100 x2=7 x3=7"],
    input: ["2nd input", s.input === "constant" ? `constant ${i.constant}` : `register ${i.op === "store" ? REGS.x2 : REGS.x3}`],
    alu: ["ALU", `${o.a} ${i.op === "branch" ? "-" : "+"} ${o.b} = ${o.alu}`],
    memory: ["Data memory", o.stored ? `[${o.stored.at}] = ${o.stored.value}` : s.save === "memory" ? `[${o.alu}] is ${o.found}` : "not used"],
    save: ["Save", o.x5 === null ? "nothing" : `x5 = ${o.x5}`],
  };
}

/* ------------------------------------------------------------------ state */
export type Prediction = "typical" | "average" | "slowest";
export interface State { op: Op; switches: Switches; done: Op[]; clock: number; /** shortest tick tried */ shortest: number; cut: boolean; prediction: Prediction | null }
export type Action =
  | { type: "instr"; op: Op }
  | { [K in keyof Switches]: { type: "switch"; name: K; value: Switches[K] } }[keyof Switches]
  | { type: "clock"; value: number }
  | { type: "cut" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ op: "add", switches: { ...instr("add").right }, done: ["add"], clock: CLOCK.max, shortest: CLOCK.max, cut: false, prediction: null });
/** the reader has seen a tick that was too short */
export const revealed = (s: State) => s.shortest < SLOWEST;

const mark = (s: State): State => (wrong(instr(s.op), s.switches).length || s.done.includes(s.op) ? s : { ...s, done: [...s.done, s.op] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    // the switches stay as they are: setting them is the reader's job
    case "instr": return mark({ ...s, op: a.op });
    case "switch": return mark({ ...s, switches: { ...s.switches, [a.name]: a.value } });
    case "clock": {
      const clock = Math.min(CLOCK.max, Math.max(CLOCK.min, a.value));
      return { ...s, clock, shortest: Math.min(s.shortest, clock) };
    }
    case "cut": return { ...s, cut: !s.cut };
    case "predict": return revealed(s) ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
