// Calling-convention playground: checkout calls total, total calls tax, and three teams compiled
// them apart. The reader decides where total keeps the subtotal while tax runs.
//
// Purpose. After this, the reader can answer: "Where can a value stay while another function
// runs, and who has to save it?" A register the callee may overwrite is lost after some builds of
// the callee and not after others. A register the callee must put back is safe, and then you owe
// the same favour to your own caller.
//
// The model is a small CPU: registers, a stack, and the instructions of the three functions.
// It follows the System V x86-64 rules for the registers it has. rbx must be kept by the
// function that is called; rax, rcx, rdx and rdi may be overwritten.

export type Reg = "rax" | "rbx" | "rcx" | "rdx" | "rdi";
export const REGS: Reg[] = ["rax", "rbx", "rcx", "rdx", "rdi"];
export type Place = "rcx" | "rcx-saved" | "rbx" | "rbx-saved";
export const PLACES: Place[] = ["rcx", "rcx-saved", "rbx", "rbx-saved"];
export type Build = "1" | "2" | "3";
export const BUILDS: Build[] = ["1", "2", "3"];
export type FnName = "checkout" | "total" | "tax";
export const ORDER = 7041;

type Op =
  | { op: "mov"; to: Reg; from: Reg | number }
  | { op: "add"; to: Reg; from: Reg }
  | { op: "shr"; to: Reg; by: number }
  | { op: "div"; by: Reg }
  | { op: "push" | "pop"; reg: Reg }
  | { op: "call"; fn: FnName }
  | { op: "ret" }
  | { op: "charge" };
export interface Instr { fn: FnName; text: string; why: string; op: Op }

export interface Config { place: Place; build: Build; forgot: boolean; subtotal: number }

const keepReg = (p: Place): Reg => (p.startsWith("rbx") ? "rbx" : "rcx");
const saves = (p: Place) => p.endsWith("saved");

/** The three compiled functions, as one list of instructions. */
export function program({ place, build, forgot, subtotal }: Config): Instr[] {
  const out: Instr[] = [];
  const add = (fn: FnName, text: string, why: string, op: Op) => out.push({ fn, text, why, op });
  add("checkout", `mov rbx, ${ORDER}`, "checkout keeps the order number in rbx. It needs it after the call.", { op: "mov", to: "rbx", from: ORDER });
  add("checkout", `mov rdi, ${subtotal}`, "The first argument goes in rdi. Both sides agreed on that.", { op: "mov", to: "rdi", from: subtotal });
  add("checkout", "call total", "call pushes the address to come back to, and jumps.", { op: "call", fn: "total" });
  add("checkout", "charge(rbx, rax)", "", { op: "charge" });

  const k = keepReg(place);
  if (place === "rbx-saved") add("total", "push rbx", "total puts its caller's rbx on the stack before using the register.", { op: "push", reg: "rbx" });
  add("total", `mov ${k}, rdi`, `total keeps the subtotal in ${k}, because the sum needs it later.`, { op: "mov", to: k, from: "rdi" });
  if (place === "rcx-saved") add("total", "push rcx", "total puts the subtotal in its own frame, where tax has no business.", { op: "push", reg: "rcx" });
  add("total", "call tax", "The subtotal is still in rdi, so it is also tax's argument.", { op: "call", fn: "tax" });
  if (place === "rcx-saved" && !forgot) add("total", "pop rcx", "The subtotal comes back from the frame, whatever tax did to rcx.", { op: "pop", reg: "rcx" });
  add("total", `add rax, ${k}`, "", { op: "add", to: "rax", from: k });
  if (place === "rbx-saved" && !forgot) add("total", "pop rbx", "The caller's rbx goes back where it was.", { op: "pop", reg: "rbx" });
  add("total", "ret", "", { op: "ret" });

  if (build === "3") add("tax", "push rbx", "This build of tax wants rbx, so it saves the old value first.", { op: "push", reg: "rbx" });
  add("tax", "mov rax, rdi", "tax starts from the subtotal.", { op: "mov", to: "rax", from: "rdi" });
  if (build === "1") add("tax", "shr rax, 2", "A shift by 2 divides by 4. This build touches rax and nothing else.", { op: "shr", to: "rax", by: 2 });
  else {
    const d: Reg = build === "2" ? "rcx" : "rbx";
    add("tax", "mov rdx, 0", "div also reads rdx, so it has to be 0.", { op: "mov", to: "rdx", from: 0 });
    add("tax", `mov ${d}, [divisor]`, build === "2" ? "The divisor, 4, comes from config. tax may use rcx without asking." : "The divisor, 4, comes from config. rbx is free to use now.", { op: "mov", to: d, from: 4 });
    add("tax", `div ${d}`, "The tax is in rax, where a result belongs.", { op: "div", by: d });
    if (build === "3") add("tax", "pop rbx", "tax puts back the rbx it found.", { op: "pop", reg: "rbx" });
  }
  add("tax", "ret", "", { op: "ret" });
  return out;
}

export interface Slot { value: number; label: string; owner: FnName; ret?: number }
export interface Moment { pc: number; regs: Record<Reg, number | null>; changed: Reg | null; stack: Slot[]; note: string }
export interface Outcome { kind: "ok" | "amount" | "order" | "both" | "crash"; amount: number | null; order: number | null }
export interface Run { moments: Moment[]; outcome: Outcome }

export const rightTotal = (subtotal: number) => subtotal + Math.floor(subtotal / 4);

export function run(cfg: Config): Run {
  const code = program(cfg);
  const at = (fn: FnName) => code.findIndex((i) => i.fn === fn);
  const regs: Record<Reg, number | null> = { rax: null, rbx: null, rcx: null, rdx: null, rdi: null };
  const stack: Slot[] = [];
  const moments: Moment[] = [];
  let pc = 0;
  for (;;) {
    const i = code[pc], here = pc;
    let changed: Reg | null = null, note = i.why;
    const set = (r: Reg, v: number | null) => { regs[r] = v; changed = r; };
    const snap = () => moments.push({ pc: here, regs: { ...regs }, changed, stack: stack.map((s) => ({ ...s })), note });
    pc++;
    switch (i.op.op) {
      case "mov": set(i.op.to, typeof i.op.from === "number" ? i.op.from : regs[i.op.from]); break;
      case "add": {
        const a = regs[i.op.to]!, b = regs[i.op.from]!;
        set(i.op.to, a + b);
        note = b === cfg.subtotal ? `${a} + ${b}. The subtotal is still in ${i.op.from}.` : `${a} + ${b}. total expects its subtotal in ${i.op.from}, and finds what tax left there.`;
        break;
      }
      case "shr": set(i.op.to, Math.floor(regs[i.op.to]! / 2 ** i.op.by)); break;
      case "div": set("rax", Math.floor(regs.rax! / regs[i.op.by]!)); regs.rdx = 0; break;
      case "push": stack.push({ value: regs[i.op.reg]!, label: i.fn === "total" && i.op.reg === "rcx" ? "the subtotal" : `saved ${i.op.reg}`, owner: i.fn }); break;
      case "pop": set(i.op.reg, stack.pop()!.value); break;
      case "call":
        stack.push({ value: pc, label: `back to ${i.fn}`, owner: i.op.fn, ret: pc });
        pc = at(i.op.fn);
        break;
      case "ret": {
        const top = stack.pop()!;
        if (top.ret === undefined) {
          note = `ret takes the top of the stack as the address to go to. It finds ${top.value}, which is ${top.label}. The program crashes.`;
          snap();
          return { moments, outcome: { kind: "crash", amount: null, order: null } };
        }
        pc = top.ret;
        note = `ret takes the address on top of the stack and goes ${top.label}.`;
        break;
      }
      case "charge": {
        const amount = regs.rax!, order = regs.rbx!;
        const badA = amount !== rightTotal(cfg.subtotal), badO = order !== ORDER;
        const kind = badA && badO ? "both" : badA ? "amount" : badO ? "order" : "ok";
        note = `Order ${order} is charged ${money(amount)}.` + (badA ? ` It should be ${money(rightTotal(cfg.subtotal))}.` : "") + (badO ? ` The order was ${ORDER}, and total overwrote it.` : "");
        snap();
        return { moments, outcome: { kind, amount, order } };
      }
    }
    snap();
  }
}
export const money = (cents: number) => (cents / 100).toFixed(2);

/* ---------------- playground state ---------------- */

export type GoalId = "silent" | "order" | "crash" | "all";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "silent", text: "Get a wrong amount by changing only the build of tax." },
  { id: "order", text: "Charge the right amount to the wrong order." },
  { id: "all", text: "Find a place that is right with all three builds." },
  { id: "crash", text: "Make ret jump to something that is not an address." },
];
export interface State extends Config { at: number; done: boolean; goals: Record<GoalId, boolean>; seen: Record<string, Outcome> }
export type Action =
  | { type: "place"; place: Place } | { type: "build"; build: Build } | { type: "subtotal"; subtotal: number }
  | { type: "forgot" } | { type: "step" } | { type: "run" } | { type: "reset" };

export const init = (): State => ({
  place: "rcx", build: "1", forgot: false, subtotal: 1000, at: 0, done: false,
  goals: { silent: false, order: false, crash: false, all: false }, seen: {},
});
export const seenKey = (p: Place, b: Build) => `${p}/${b}`;
export const canForget = (p: Place) => saves(p);
/** A place is safe once every build has been run with it and was right. */
export const safePlaces = (s: State) => PLACES.filter((p) => BUILDS.every((b) => s.seen[seenKey(p, b)]?.kind === "ok"));

function finish(s: State, r: Run): State {
  const seen = s.forgot ? s.seen : { ...s.seen, [seenKey(s.place, s.build)]: r.outcome };
  const next = { ...s, at: r.moments.length, done: true, seen };
  const goals = { ...s.goals };
  if (r.outcome.kind === "crash") goals.crash = true;
  if (r.outcome.kind === "order") goals.order = true;
  if (PLACES.some((p) => { const k = BUILDS.map((b) => seen[seenKey(p, b)]?.kind); return k.includes("ok") && k.includes("amount"); })) goals.silent = true;
  if (safePlaces(next).length) goals.all = true;
  return { ...next, goals };
}
const rewind = (s: State): State => ({ ...s, at: 0, done: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "place": return { ...rewind(s), place: a.place, forgot: s.forgot && saves(a.place) };
    case "build": return { ...rewind(s), build: a.build };
    case "subtotal": return { ...rewind(s), subtotal: a.subtotal, seen: {} };
    case "forgot": return saves(s.place) ? { ...rewind(s), forgot: !s.forgot } : s;
    case "step": {
      if (s.done) return s;
      const r = run(s);
      return s.at + 1 >= r.moments.length ? finish(s, r) : { ...s, at: s.at + 1 };
    }
    case "run": return finish(s, run(s));
    case "reset": return init();
  }
}
