// You are the saved address: a five-step billing program that gets stopped, and the reader picks
// where it goes on.
//
// After this, the reader can answer: when the CPU stops a program for a device, a system call or a
// fault, which instruction runs when it returns, and why does a handler that only logs a crash
// spin forever?
//
// The program loads an invoice, adds it to a total, divides by the number of parts, sends the
// receipt with a system call and ends. The page of the invoice is not in memory at first, and a
// network card interrupts once, between the second and the third instruction. With zero parts the
// division faults, and no handler can repair that.
// The reader clicks the line where the program goes on. The model does what the CPU would do with
// that address: a line that is run twice has its effect twice, and a skipped line has none.
// Simplifications: one instruction per step, one register per name, a handler that returns after
// a division fault goes back to the address that was saved, as on x86-64.
// Plain state + a pure step function, so it can be tested without a browser.

export const AMOUNT = 1200;
export const CODE = [
  "amount ← load invoice",
  "total ← total + amount",
  "share ← total ÷ parts",
  "syscall: send receipt(share)",
  "exit",
] as const;
export const LAST = CODE.length - 1;
/** Handler runs in one second in the model. A C handler on one laptop managed about 138,000. */
export const PER_SECOND = 100_000;

export type StopKind = "fault" | "interrupt" | "trap" | "error";
export type Prediction = "next" | "again" | "ends";
export interface Stop { kind: StopKind; at: number }
export interface Outcome { parts: number; receipts: number[]; ended: "done" | "killed"; right: boolean }
export interface State {
  pc: number;
  amount: number;
  total: number;
  share: number;
  parts: number;
  receipts: number[];
  pageLoaded: boolean;
  packetSeen: boolean;
  stop: Stop | null;
  /** How often the logging handler has run for the division fault. */
  handled: number;
  ended: "done" | "killed" | null;
  /** Which stops the reader returned from with the address the CPU would have saved. */
  picks: { kind: StopKind; right: boolean }[];
  outcomes: Outcome[];
  prediction: Prediction | null;
}
export type Action =
  | { type: "go" }
  | { type: "resume"; line: number }
  | { type: "handler"; value: "log" | "second" | "skip" | "none" }
  | { type: "again"; parts: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const program = (parts: number) => ({
  pc: 0, amount: 0, total: 0, share: 0, parts, receipts: [] as number[], pageLoaded: false, packetSeen: false,
  stop: null, handled: 0, ended: null, picks: [] as State["picks"],
});
export const init = (): State => ({ ...program(4), outcomes: [], prediction: null });

/** The address the hardware saves: a fault points at the stopped line, the others at the next one. */
export const saved = (s: Stop): number => (s.kind === "fault" || s.kind === "error" ? s.at : s.at + 1);

const finish = (st: State, ended: "done" | "killed"): State => {
  const right = ended === "done" && st.receipts.length === 1 && st.receipts[0] === AMOUNT / st.parts;
  return { ...st, ended, stop: null, outcomes: [{ parts: st.parts, receipts: st.receipts, ended, right }, ...st.outcomes].slice(0, 6) };
};

/** Run one instruction. */
function run(st: State): State {
  switch (st.pc) {
    case 0:
      return st.pageLoaded ? { ...st, amount: AMOUNT, pc: 1 } : { ...st, stop: { kind: "fault", at: 0 } };
    case 1: {
      const s = { ...st, total: st.total + st.amount, pc: 2 };
      return st.packetSeen ? s : { ...s, stop: { kind: "interrupt", at: 1 } };
    }
    case 2:
      return st.parts === 0 ? { ...st, stop: { kind: "error", at: 2 } } : { ...st, share: st.total / st.parts, pc: 3 };
    case 3: return { ...st, stop: { kind: "trap", at: 3 } };
    default: return finish(st, "done");
  }
}

/** Run until something stops the program or it ends. */
function go(st: State): State {
  let s = st;
  for (let i = 0; i < 20 && !s.stop && !s.ended; i++) s = run(s);
  return s;
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "go": return st.stop || st.ended ? st : go(st);
    case "resume": {
      const s = st.stop;
      if (!s || s.kind === "error" || a.line < 0 || a.line > LAST) return st;
      // The kernel does its work first, whatever address follows.
      const next: State = {
        ...st, stop: null, pc: a.line,
        pageLoaded: st.pageLoaded || s.kind === "fault",
        packetSeen: st.packetSeen || s.kind === "interrupt",
        receipts: s.kind === "trap" ? [...st.receipts, st.share] : st.receipts,
        picks: [...st.picks, { kind: s.kind, right: a.line === saved(s) }],
      };
      return next.receipts.length >= 4 ? finish(next, "killed") : go(next);
    }
    case "handler": {
      if (st.stop?.kind !== "error") return st;
      if (a.value === "none") return finish(st, "killed");
      if (a.value === "skip") return go({ ...st, stop: null, pc: 3, handled: st.handled + 1 });
      return { ...st, handled: st.handled + (a.value === "log" ? 1 : PER_SECOND) };
    }
    case "again": return { ...st, ...program(a.parts) };
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

export const found = (st: State) => ({
  right: st.outcomes.some((o) => o.right),
  twice: st.outcomes.some((o) => o.receipts.length > 1),
  zero: st.outcomes.some((o) => o.parts > 0 && o.receipts[0] === 0),
  stuck: st.handled >= PER_SECOND,
});
