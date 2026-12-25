// WaitGroup, Once and Pool: a month-end export renders invoices in parallel. The reader decides who
// runs next, and two versions of the code get the same order: one with the classic mistake, one
// without.
//
// After this, the reader can answer: which question does each tool answer, and which mistake makes
// the answer wrong? (All finished? Add inside the goroutine lets Wait see 0. Happened once? A Once
// remembers a failure too. May I reuse this? A buffer handed back too early is written by the next.)
//
// The rules follow sync in Go 1.25. Wait returns at once when the counter is 0. Once and OnceValues
// run the function one time, whatever it returns. A pool on one processor gives back the buffer
// that was put last. All three outcomes were reproduced with real Go programs.
// Each tab is a list of clicks, and everything on screen is replayed from it.

export type Tab = "wait" | "once" | "pool";
export type Who = "main" | "A" | "B" | "C";
export type Inv = "A" | "B" | "C";
export const INVS: Inv[] = ["A", "B", "C"];
export type Version = "mistake" | "fixed";

export interface State {
  tab: Tab;
  /** wait: who ran, in order. A goroutine runs from start to end. */
  order: Who[];
  /** once: for each request, whether the key service was up. */
  sends: boolean[];
  up: boolean;
  /** pool: whose next step ran. Step 1 renders into a buffer, step 2 saves the file. */
  steps: Inv[];
  found: { early: boolean; stuck: boolean; mixed: boolean; lucky: boolean };
}
export type Action =
  | { type: "tab"; tab: Tab }
  | { type: "run"; who: Who }
  | { type: "service"; up: boolean }
  | { type: "send" }
  | { type: "step"; who: Inv }
  | { type: "clear" }
  | { type: "reset" };

export interface WaitView { counter: number; saved: Inv[]; main: "not there yet" | "waiting" | "returned"; /** files stored when Wait returned */ atReturn: number | null }
export function waitView(order: Who[], v: Version): WaitView {
  // wg.Go adds before it starts the goroutine, so the counter is 3 before anybody runs.
  const s: WaitView = { counter: v === "fixed" ? INVS.length : 0, saved: [], main: "not there yet", atReturn: null };
  const check = () => { if (s.main === "waiting" && s.counter === 0) { s.main = "returned"; s.atReturn = s.saved.length; } };
  for (const who of order) {
    if (who === "main") { s.main = "waiting"; check(); continue; }
    if (v === "mistake") s.counter++; // its own first line
    s.saved.push(who);
    s.counter--;
    check();
  }
  return s;
}

export interface OnceView { calls: number; results: boolean[]; has: "nothing" | "key" | "error" }
export function onceView(sends: boolean[], v: Version): OnceView {
  const s: OnceView = { calls: 0, results: [], has: "nothing" };
  for (const up of sends) {
    if (s.has === "nothing" || (v === "fixed" && s.has === "error")) {
      s.calls++;
      s.has = up ? "key" : "error";
    }
    s.results.push(s.has === "key");
  }
  // The fixed version keeps no error between requests.
  if (v === "fixed" && s.has === "error") s.has = "nothing";
  return s;
}

export interface PoolView { buffers: { holds: Inv; free: boolean }[]; saved: Partial<Record<Inv, Inv>>; at: Partial<Record<Inv, number>> }
export function poolView(steps: Inv[], v: Version): PoolView {
  const s: PoolView = { buffers: [], saved: {}, at: {} };
  const free: number[] = [];
  for (const who of steps) {
    if (s.at[who] === undefined) {
      const i = free.pop() ?? s.buffers.push({ holds: who, free: false }) - 1;
      s.buffers[i] = { holds: who, free: v === "mistake" };
      s.at[who] = i;
      if (v === "mistake") free.push(i); // defer bufs.Put(buf) in render
    } else if (s.saved[who] === undefined) {
      const i = s.at[who]!;
      s.saved[who] = s.buffers[i].holds;
      if (v === "fixed") { s.buffers[i].free = true; free.push(i); }
    }
  }
  return s;
}
export const wrongFiles = (p: PoolView) => INVS.filter((i) => p.saved[i] !== undefined && p.saved[i] !== i);
export const stepsOf = (s: State, who: Inv) => s.steps.filter((x) => x === who).length;

const none = { early: false, stuck: false, mixed: false, lucky: false };
export const init = (): State => ({ tab: "wait", order: [], sends: [], up: false, steps: [], found: none });
export const MAX_SENDS = 8;

function judge(s: State): State {
  const w = waitView(s.order, "mistake"), p = poolView(s.steps, "mistake"), o = onceView(s.sends, "mistake");
  const saved = INVS.filter((i) => p.saved[i]).length, f = s.found;
  return {
    ...s, found: {
      early: f.early || (w.atReturn !== null && w.atReturn < INVS.length),
      stuck: f.stuck || s.sends.some((up, i) => up && !o.results[i]),
      mixed: f.mixed || wrongFiles(p).length > 0,
      lucky: f.lucky || (saved === INVS.length && wrongFiles(p).length === 0),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "tab": return { ...s, tab: a.tab };
    case "run": return s.order.includes(a.who) ? s : judge({ ...s, order: [...s.order, a.who] });
    case "service": return { ...s, up: a.up };
    case "send": return s.sends.length >= MAX_SENDS ? s : judge({ ...s, sends: [...s.sends, s.up] });
    case "step": return stepsOf(s, a.who) >= 2 ? s : judge({ ...s, steps: [...s.steps, a.who] });
    case "clear": return s.tab === "wait" ? { ...s, order: [] } : s.tab === "once" ? { ...s, sends: [], up: false } : { ...s, steps: [] };
    case "reset": return init();
  }
}
