// Purpose: after this, the reader can answer "why is my page frozen although I use await?"
// Insight: the microtask queue is emptied before the next task and before drawing. Work must come back as a
// new task, or run in a worker, to let clicks and drawing through.
//
// The view blocks the reader's own page for real and measures it. This model holds the results and a
// small copy of the loop, which predicts the order and the longest time without a break.

export type Way = "loop" | "micro" | "task" | "worker";
export const WAYS: Way[] = ["loop", "micro", "task", "worker"];
export const SLICES = 100;

/** A job says what it does and may add more work. */
export interface Job { name: string; ms?: number; tasks?: Job[]; micro?: Job[] }
export interface Trace { order: string[]; /** ms between two chances to draw */ gaps: number[] }
/** The loop of a page: one task, then all microtasks, then a chance to draw. */
export function run(first: Job[]): Trace {
  const tasks = [...first], order: string[] = [], gaps: number[] = [];
  while (tasks.length) {
    const micro: Job[] = [];
    let gap = 0;
    const exec = (j: Job) => { order.push(j.name); gap += j.ms ?? 0; tasks.push(...(j.tasks ?? [])); micro.push(...(j.micro ?? [])); };
    exec(tasks.shift()!);
    while (micro.length) exec(micro.shift()!);
    gaps.push(gap);
  }
  return { order, gaps };
}
/** The job of the playground as a chain of slices. */
export function chain(way: "loop" | "micro" | "task", ms: number, slices = SLICES): Job {
  if (way === "loop") return { name: "job", ms };
  let next: Job | null = null;
  for (let i = 0; i < slices; i++) next = { name: "slice", ms: ms / slices, [way === "micro" ? "micro" : "tasks"]: next ? [next] : [] };
  return next!;
}
/** Longest time in which the page can neither draw nor react. */
export const frozen = (way: Way, ms: number) => (way === "worker" ? 0 : Math.max(...run([chain(way, ms)]).gaps));

export interface Result { total: number; gap: number; /** how long the reader's press waited, if there was one */ click: number | null }
export type Order = "timer" | "promise" | "both";
export interface State {
  log: string[];
  ran: boolean;
  prediction: Order | null;
  way: Way;
  ms: number;
  running: boolean;
  clicks: number;
  results: Partial<Record<Way, Result>>;
}
export const init = (): State => ({ log: [], ran: false, prediction: null, way: "loop", ms: 1000, running: false, clicks: 0, results: {} });

export type Action =
  | { type: "log"; line: string }
  | { type: "clearLog" }
  | { type: "predict"; value: Order }
  | { type: "way"; way: Way }
  | { type: "ms"; ms: number }
  | { type: "start" }
  | { type: "click"; waited: number }
  | { type: "done"; way: Way; total: number; gap: number }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "clearLog": return { ...s, log: [] };
    case "log": return { ...s, log: [...s.log, a.line].slice(-6), ran: s.ran || a.line === "timer" };
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "way": return s.running ? s : { ...s, way: a.way };
    case "ms": return s.running ? s : { ...s, ms: a.ms, results: {} };
    case "start": {
      const results = { ...s.results };
      delete results[s.way];
      return { ...s, running: true, clicks: 0, results };
    }
    case "click": {
      // a press during a frozen job is delivered after it, sometimes after the job has reported its end
      const r = s.results[s.way], waited = Math.max(0, a.waited);
      const results = { ...s.results, [s.way]: { total: r?.total ?? 0, gap: r?.gap ?? 0, click: Math.max(r?.click ?? 0, waited) } };
      return { ...s, clicks: s.clicks + 1, results: s.running || (r && r.click === null && waited > 60) ? results : s.results };
    }
    case "done": return { ...s, running: false, results: { ...s.results, [a.way]: { total: a.total, gap: a.gap, click: s.results[a.way]?.click ?? null } } };
    case "reset": return init();
  }
}
