// Control flow in machine code: step a message dispatcher one x86-64 instruction at a time.
//
// After this, the reader can answer: what do if, for and switch turn into, and why does the
// check `kind > 7` let the byte 0xFF through when it is loaded as a signed number?
//
// The program is a loop over message kinds, a range check and a dispatch. It is written the way
// compilers write it: the loop tests at the bottom and jumps back, the check is cmp plus one
// conditional jump, and the dispatch is either a jump table or a chain of compares. Flags follow
// Intel's manual: cmp subtracts and keeps only the flags, jg reads ZF, SF and OF, ja reads CF and
// ZF. A signed load and a signed jump together let -1 reach the table, which then reads the eight
// bytes before its first entry.
// Plain state + a pure step function, so it can be tested without a browser.

export type Load = "movsx" | "movzx";
export type Guard = "jg" | "ja";
export type Dispatch = "table" | "chain";
export type BatchId = "heartbeat" | "normal" | "reversals";
export type Prediction = "skip" | "through";
export type Cond = "jg" | "ja" | "je" | "jl";
export type ChallengeId = "wild" | "fixLoad" | "fixJump" | "count";

export const KINDS = ["charge", "refund", "payout", "dispute", "invoice", "credit", "transfer", "reversal"];
export const BATCHES: { id: BatchId; label: string; kinds: number[] }[] = [
  { id: "heartbeat", label: "payout, heartbeat (0xFF)", kinds: [2, 255] },
  { id: "normal", label: "charge, payout", kinds: [0, 2] },
  { id: "reversals", label: "three reversals (7)", kinds: [7, 7, 7] },
];

export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "wild", text: "Send the heartbeat and make the program jump through an entry that is not in the table." },
  { id: "fixLoad", text: "Skip the heartbeat safely by changing only the load." },
  { id: "fixJump", text: "Skip the heartbeat safely by changing only the jump." },
  { id: "count", text: "Run three reversals through the table and through the chain, and compare the instruction counts." },
];

export interface Flags { ZF: 0 | 1; SF: 0 | 1; CF: 0 | 1; OF: 0 | 1 }

export type Op =
  | { op: "zero" }
  | { op: "load"; how: Load }
  | { op: "cmpRax"; imm: number }
  | { op: "cmpRbx"; imm: number }
  | { op: "jcc"; cond: Cond; to: string }
  | { op: "jmp"; to: string }
  | { op: "jmpTable" }
  | { op: "count"; kind: number }
  | { op: "skip" }
  | { op: "next" }
  | { op: "ret" };

export interface Line { label?: string; asm: string; source: string; op: Op }

const U64 = BigInt(1) << BigInt(64);
const u64 = (n: number | bigint) => BigInt.asUintN(64, BigInt(n));
const i64 = (n: number | bigint) => BigInt.asIntN(64, BigInt(n));
const bit = (b: boolean): 0 | 1 => (b ? 1 : 0);

/** Flags after cmp a, b (a - b in 64 bits, result thrown away). */
export function cmpFlags(a: number, b: number): Flags {
  const r = i64(BigInt(a) - BigInt(b));
  return {
    ZF: bit(r === BigInt(0)),
    SF: bit(r < BigInt(0)),
    CF: bit(u64(a) < u64(b)), // a borrow: the unsigned subtraction went below zero
    OF: bit(BigInt(a) - BigInt(b) !== r), // the signed result did not fit
  };
}

/** Flags after add a, b in 64 bits. */
export function addFlags(a: number, b: number): Flags {
  const r = i64(BigInt(a) + BigInt(b));
  return { ZF: bit(r === BigInt(0)), SF: bit(r < BigInt(0)), CF: bit(u64(a) + u64(b) >= U64), OF: bit(BigInt(a) + BigInt(b) !== r) };
}

/** The conditions from the Jcc page of Intel's manual. */
export function taken(cond: Cond, f: Flags): boolean {
  switch (cond) {
    case "jg": return f.ZF === 0 && f.SF === f.OF;
    case "ja": return f.CF === 0 && f.ZF === 0;
    case "je": return f.ZF === 1;
    case "jl": return f.SF !== f.OF;
  }
}

export const COND_TEXT: Record<Cond, string> = {
  jg: "ZF = 0 and SF = OF (signed greater)",
  ja: "CF = 0 and ZF = 0 (unsigned above)",
  je: "ZF = 1 (equal)",
  jl: "SF ≠ OF (signed less)",
};

export const loadByte = (b: number, how: Load) => (how === "movsx" && b > 127 ? b - 256 : b);

export function program(load: Load, guard: Guard, dispatch: Dispatch, n: number): Line[] {
  const p: Line[] = [
    { asm: "xor   ebx, ebx", source: "i = 0", op: { op: "zero" } },
    { asm: "jmp   test", source: "for: test first", op: { op: "jmp", to: "test" } },
    { label: "body", asm: `${load} ${load === "movsx" ? "rax" : "eax"}, byte [rsi+rbx]`, source: `kind = msg[i], ${load === "movsx" ? "signed" : "unsigned"}`, op: { op: "load", how: load } },
    { asm: "cmp   rax, 7", source: "if (kind > 7)", op: { op: "cmpRax", imm: 7 } },
    { asm: `${guard}    unknown`, source: "  skip it", op: { op: "jcc", cond: guard, to: "unknown" } },
  ];
  if (dispatch === "table") p.push({ asm: "jmp   [table+rax*8]", source: "switch (kind)", op: { op: "jmpTable" } });
  else {
    KINDS.forEach((k, i) => p.push(
      { asm: `cmp   rax, ${i}`, source: i === 0 ? "switch (kind)" : "", op: { op: "cmpRax", imm: i } },
      { asm: `je    k${i}`, source: `case ${i}: ${k}`, op: { op: "jcc", cond: "je", to: `k${i}` } },
    ));
    p.push({ asm: "jmp   unknown", source: "default", op: { op: "jmp", to: "unknown" } });
  }
  KINDS.forEach((k, i) => p.push(
    { label: `k${i}`, asm: `add   qword [done+${i * 8}], 1`, source: `${k}()`, op: { op: "count", kind: i } },
    { asm: "jmp   next", source: "break", op: { op: "jmp", to: "next" } },
  ));
  p.push(
    { label: "unknown", asm: "add   qword [skipped], 1", source: "skipped++", op: { op: "skip" } },
    { label: "next", asm: "add   rbx, 1", source: "i++", op: { op: "next" } },
    { label: "test", asm: `cmp   rbx, ${n}`, source: `i < ${n}`, op: { op: "cmpRbx", imm: n } },
    { asm: "jl    body", source: "loop again", op: { op: "jcc", cond: "jl", to: "body" } },
    { asm: "ret", source: "return", op: { op: "ret" } },
  );
  return p;
}

export const lineOf = (p: Line[], label: string) => p.findIndex((l) => l.label === label);

export interface Cpu {
  pc: number;
  rax: number | null;
  rbx: number | null;
  flags: Flags | null;
  executed: number;
  jumps: number;
  handled: number[];
  skipped: number;
  /** The line that just ran, for highlighting, and what it did. */
  last: number | null;
  note: string;
  end: "running" | "done" | "wild";
}

export interface Finished { id: number; load: Load; guard: Guard; dispatch: Dispatch; batch: BatchId; executed: number; end: "done" | "wild"; handled: number; skipped: number }

export interface State {
  load: Load;
  guard: Guard;
  dispatch: Dispatch;
  batch: BatchId;
  cpu: Cpu;
  finished: Finished[];
  nextId: number;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<ChallengeId, boolean>;
}

export type Action =
  | { type: "load"; value: Load }
  | { type: "guard"; value: Guard }
  | { type: "dispatch"; value: Dispatch }
  | { type: "batch"; value: BatchId }
  | { type: "step" }
  | { type: "run" }
  | { type: "restart" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const boot = (): Cpu => ({ pc: 0, rax: null, rbx: null, flags: null, executed: 0, jumps: 0, handled: KINDS.map(() => 0), skipped: 0, last: null, note: "Press Step to run the marked line.", end: "running" });

export const init = (): State => ({
  load: "movsx", guard: "jg", dispatch: "table", batch: "heartbeat", cpu: boot(), finished: [], nextId: 1, prediction: null, revealed: false,
  done: { wild: false, fixLoad: false, fixJump: false, count: false },
});

export const kindsOf = (s: State) => BATCHES.find((b) => b.id === s.batch)!.kinds;
export const linesOf = (s: State) => program(s.load, s.guard, s.dispatch, kindsOf(s).length);

export const fmt = (n: number | bigint) => {
  const t = n.toString();
  return (t[0] === "-" ? "−" : "") + t.replace("-", "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};
/** The same 64 bits read as unsigned. */
export const unsigned = (n: number) => fmt(u64(n));
export const hex64 = (n: number) => "0x" + u64(n).toString(16).toUpperCase().padStart(16, "0");

export const flagText = (f: Flags) => `ZF=${f.ZF} SF=${f.SF} CF=${f.CF} OF=${f.OF}`;

/** Run one instruction. */
export function exec(p: Line[], kinds: number[], c: Cpu): Cpu {
  if (c.end !== "running") return c;
  const { op } = p[c.pc];
  const n: Cpu = { ...c, pc: c.pc + 1, last: c.pc, executed: c.executed + 1 };
  const go = (to: string) => { n.pc = lineOf(p, to); n.jumps++; };
  switch (op.op) {
    case "zero": return { ...n, rbx: 0, flags: { ZF: 1, SF: 0, CF: 0, OF: 0 }, note: "xor of a register with itself gives 0. This is i = 0." };
    case "load": {
      const b = kinds[c.rbx!];
      const v = loadByte(b, op.how);
      const h = "0x" + b.toString(16).toUpperCase().padStart(2, "0");
      return { ...n, rax: v, note: op.how === "movsx" ? `Loads the byte ${h} and fills the upper bits with its top bit. rax = ${fmt(v)}.` : `Loads the byte ${h} and fills the upper bits with zeros. rax = ${fmt(v)}.` };
    }
    case "cmpRax": case "cmpRbx": {
      const a = op.op === "cmpRax" ? c.rax! : c.rbx!;
      const f = cmpFlags(a, op.imm);
      return { ...n, flags: f, note: `Computes ${fmt(a)} − ${op.imm} and keeps only the flags: ${flagText(f)}. Nothing has been decided yet.` };
    }
    case "jcc": {
      const yes = taken(op.cond, c.flags!);
      if (yes) go(op.to);
      n.note = `${op.cond} jumps when ${COND_TEXT[op.cond]}. Now ${flagText(c.flags!)}, so ${yes ? `it jumps to ${op.to}` : "it does not jump, and the next line runs"}.`;
      return n;
    }
    case "jmp": go(op.to); n.note = `Always jumps, to ${op.to}. It reads no flags.`; return n;
    case "jmpTable": {
      const k = c.rax!;
      if (k < 0 || k >= KINDS.length) return { ...n, pc: c.pc, end: "wild", note: `Reads table entry ${fmt(k)}, ${k < 0 ? `the 8 bytes ${-k * 8} before the table` : `past the end of the table`}. They are not a handler's address, and the CPU jumps there anyway.` };
      go(`k${k}`);
      n.note = `Reads entry ${k} of the table and jumps to the address in it. One jump, whatever the kind.`;
      return n;
    }
    case "count": {
      const handled = [...c.handled];
      const f = addFlags(handled[op.kind], 1);
      handled[op.kind]++;
      return { ...n, handled, flags: f, note: `The ${KINDS[op.kind]} handler runs. The add changed the flags too.` };
    }
    case "skip": return { ...n, skipped: c.skipped + 1, flags: addFlags(c.skipped, 1), note: "The message is counted as unknown and skipped." };
    case "next": return { ...n, rbx: c.rbx! + 1, flags: addFlags(c.rbx!, 1), note: `i++. rbx = ${c.rbx! + 1}.` };
    case "ret": return { ...n, pc: c.pc, end: "done", note: "The loop's last test failed, so execution fell through to ret." };
  }
}

function advance(s: State, cpu: Cpu): State {
  const p = linesOf(s);
  // the prediction is about this one jump: the signed check, with -1 in rax
  const op = cpu.last === null ? null : p[cpu.last].op;
  const revealed = s.revealed || (op?.op === "jcc" && op.cond === "jg" && cpu.rax === -1);
  if (cpu.end === "running") return { ...s, cpu, revealed };
  const f: Finished = { id: s.nextId, load: s.load, guard: s.guard, dispatch: s.dispatch, batch: s.batch, executed: cpu.executed, end: cpu.end, handled: cpu.handled.reduce((a, b) => a + b, 0), skipped: cpu.skipped };
  const finished = [f, ...s.finished].slice(0, 8);
  const ok = cpu.end === "done" && s.batch === "heartbeat" && s.dispatch === "table";
  const rev = (d: Dispatch) => finished.some((x) => x.batch === "reversals" && x.dispatch === d);
  return {
    ...s, cpu, revealed, finished, nextId: s.nextId + 1,
    done: {
      wild: s.done.wild || cpu.end === "wild",
      fixLoad: s.done.fixLoad || (ok && s.load === "movzx" && s.guard === "jg"),
      fixJump: s.done.fixJump || (ok && s.load === "movsx" && s.guard === "ja"),
      count: s.done.count || (rev("table") && rev("chain")),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "load": return { ...s, load: a.value, cpu: boot() };
    case "guard": return { ...s, guard: a.value, cpu: boot() };
    case "dispatch": return { ...s, dispatch: a.value, cpu: boot() };
    case "batch": return { ...s, batch: a.value, cpu: boot() };
    case "restart": return { ...s, cpu: boot() };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "step": return s.cpu.end !== "running" ? s : advance(s, exec(linesOf(s), kindsOf(s), s.cpu));
    case "run": {
      let t = s;
      while (t.cpu.end === "running") t = step(t, { type: "step" });
      return t;
    }
    case "reset": return init();
  }
}

export function finishedText(f: Finished): string {
  const b = BATCHES.find((x) => x.id === f.batch)!;
  const how = `${f.load} + ${f.guard}, ${f.dispatch === "table" ? "jump table" : "compare chain"}, ${b.label}`;
  return f.end === "wild"
    ? `${how}: jumped through table entry −1 after ${f.executed} instructions.`
    : `${how}: ${f.handled} handled, ${f.skipped} skipped, ${f.executed} instructions.`;
}
