// After this, the reader can answer: when several threads give up their share, how does exactly one of them know it was the last?
// Insight: subtracting and then looking are two steps, and another thread fits in between. The subtraction
// itself returns what was there before. Exactly one thread gets back a 1, so exactly one frees.

export type Way = "subLook" | "lookSub" | "answer";
export type Prediction = "once" | "twice" | "never";
export interface Op { kind: "sub" | "look" | "free" | "done"; text: string }
export interface Thread { pc: number; saw: number | null; freed: boolean; done: boolean }
export interface Run { way: Way; count: number; threads: Thread[]; freed: number; log: { who: number; text: string }[] }

export const WAYS: { value: Way; label: string }[] = [
  { value: "subLook", label: "subtract, then look" }, { value: "lookSub", label: "look, then subtract" }, { value: "answer", label: "use what the subtraction returns" },
];
export const NAMES = ["disk writer", "replica writer", "checksum"];

export const start = (way: Way, n: number): Run => ({
  way, count: n, freed: 0, log: [], threads: Array.from({ length: n }, () => ({ pc: 0, saw: null, freed: false, done: false })),
});

/** What a thread will do next, in words. */
export function next(r: Run, who: number): string {
  const t = r.threads[who];
  if (t.done) return t.freed ? "gave the buffer back" : "left, not the last";
  if (r.way === "answer") return "fetch_sub(1), returns the old count";
  if (r.way === "subLook") return t.pc === 0 ? "fetch_sub(1)" : "load: is it 0?";
  return t.pc === 0 ? "load: is it 1?" : "fetch_sub(1)";
}

export function advance(r: Run, who: number): Run {
  const t = { ...r.threads[who] };
  if (t.done) return r;
  let { count, freed } = r, text = "";
  const free = () => { t.freed = true; t.done = true; freed++; };
  const isSub = r.way === "answer" || (r.way === "subLook") === (t.pc === 0);
  if (isSub) {
    const before = count--;
    text = `subtracts, ${before} → ${count}`;
    if (r.way === "answer") { if (before === 1) { free(); text += ". It was the last: gives the buffer back"; } else t.done = true; }
    if (r.way === "lookSub") t.done = true;
  } else {
    t.saw = count;
    text = `sees ${count}`;
    if (count === (r.way === "subLook" ? 0 : 1)) { free(); text += ", so gives the buffer back"; } else if (r.way === "subLook") t.done = true;
  }
  t.pc++;
  return { ...r, count, freed, threads: r.threads.map((x, i) => (i === who ? t : x)), log: [...r.log, { who, text }] };
}
export const over = (r: Run) => r.threads.every((t) => t.done);

/** Play every order of steps and count how often the buffer goes back once, twice or never. */
export function everyOrder(way: Way, n: number): { orders: number; never: number; once: number; more: number } {
  const out = { orders: 0, never: 0, once: 0, more: 0 };
  const go = (r: Run) => {
    if (over(r)) { out.orders++; if (r.freed === 0) out.never++; else if (r.freed === 1) out.once++; else out.more++; return; }
    r.threads.forEach((t, i) => { if (!t.done) go(advance(r, i)); });
  };
  go(start(way, n));
  return out;
}

export interface State { run: Run; prediction: Prediction | null; revealed: boolean; tried: ({ way: Way; n: number } & ReturnType<typeof everyOrder>)[] }
export type Action =
  | { type: "predict"; value: Prediction } | { type: "way"; value: Way } | { type: "threads"; value: number }
  | { type: "step"; who: number } | { type: "again" } | { type: "every" } | { type: "reset" };

export const init = (): State => ({ run: start("subLook", 2), prediction: null, revealed: false, tried: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "way": return { ...s, run: start(a.value, s.run.threads.length) };
    case "threads": return { ...s, run: start(s.run.way, a.value) };
    case "step": {
      const run = advance(s.run, a.who);
      return { ...s, run, revealed: s.revealed || (over(run) && run.freed > 1) };
    }
    case "again": return { ...s, run: start(s.run.way, s.run.threads.length) };
    case "every": {
      const { way, threads: { length: n } } = s.run;
      return { ...s, revealed: s.revealed || way === "subLook", tried: [...s.tried.filter((t) => t.way !== way || t.n !== n), { way, n, ...everyOrder(way, n) }] };
    }
    case "reset": return init();
  }
}
