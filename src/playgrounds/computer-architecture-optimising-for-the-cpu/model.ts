// May the compiler do it? One loop, one obvious shortcut, and the case that forbids it.
//
// After this, the reader can answer: why does the compiler leave a load and a store in my hot loop
// although a register would do, and what can I write so that it does not have to?
//
// The loop adds six sizes to `total`, which is a value in memory. The shortcut keeps the running
// total in a register and stores it once at the end. The reader decides where `total` lives: in a
// place of its own, or in one of the six cells the loop reads. Both programs run on that memory.
// "local" is a rewrite of the source with a local variable. "promise" stands for a language rule
// or keyword that says the two never overlap (Rust's &mut, C's restrict).
// Simplifications: 6 cycles per element when the total goes through memory (each load waits for
// the store before it) and 1 when it stays in a register, plus 6 to start. No vector instructions.
// Plain state + a pure step function, so it can be tested without a browser.

export const SIZES = [3, 5, 2, 4, 1, 6] as const;
export const START = 20;
export const CYCLES = { memory: 6, register: 1, start: 6 } as const;

export type Tell = "nothing" | "local" | "promise";
export type Prediction = "always" | "depends" | "never";
export interface Trace { read: number; total: number }
export interface Program { result: number; trace: Trace[]; cycles: number }
export interface Run { at: number | null; tell: Tell; memory: Program; register: Program; used: "memory" | "register"; result: number; cycles: number; meant: number; ok: boolean }
export interface State { at: number | null; tell: Tell; runs: Run[]; prediction: Prediction | null }
export type Action =
  | { type: "place"; at: number | null }
  | { type: "tell"; value: Tell }
  | { type: "run" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const cycles = (k: "memory" | "register") => CYCLES.start + CYCLES[k] * SIZES.length;

/** Run one of the two programs on real memory: cells 0-5 are the sizes, cell 6 is free. */
export function execute(kind: "memory" | "register", at: number | null): Program {
  const mem = [...SIZES, START], t = at ?? SIZES.length, trace: Trace[] = [];
  let reg = mem[t];
  for (let i = 0; i < SIZES.length; i++) {
    const read = mem[i];
    if (kind === "memory") { mem[t] = mem[t] + read; trace.push({ read, total: mem[t] }); }
    else { reg += read; trace.push({ read, total: reg }); }
  }
  if (kind === "register") mem[t] = reg;
  return { result: mem[t], trace, cycles: cycles(kind) };
}

export function measure(at: number | null, tell: Tell): Run {
  const memory = execute("memory", at), register = execute("register", at);
  const used = tell === "nothing" ? "memory" : "register";
  const did = used === "memory" ? memory : register;
  // A local variable changes what the source says, so its own result is the meant one.
  const meant = tell === "local" ? register.result : memory.result;
  return { at, tell, memory, register, used, result: did.result, cycles: did.cycles, meant, ok: did.result === meant };
}

export const init = (): State => ({ at: null, tell: "nothing", runs: [], prediction: null });

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "place": return a.at !== null && (a.at < 0 || a.at >= SIZES.length) ? st : { ...st, at: a.at };
    case "tell": return { ...st, tell: a.value };
    case "run": {
      const r = measure(st.at, st.tell);
      return { ...st, runs: [r, ...st.runs.filter((x) => x.at !== r.at || x.tell !== r.tell)].slice(0, 12) };
    }
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

export const found = (st: State) => ({
  same: st.runs.some((r) => r.at === null),
  differ: st.runs.some((r) => r.memory.result !== r.register.result),
  harmless: st.runs.some((r) => r.at !== null && r.memory.result === r.register.result),
  fast: st.runs.some((r) => r.tell === "local"),
  broken: st.runs.some((r) => !r.ok),
});

/** The reader's slow and fast runs, once both exist. */
export function compare(st: State): { slow: Run; fast: Run; clash: Run | null } | null {
  const slow = st.runs.find((r) => r.used === "memory"), fast = st.runs.find((r) => r.used === "register" && r.ok);
  return slow && fast ? { slow, fast, clash: st.runs.find((r) => r.memory.result !== r.register.result) ?? null } : null;
}
