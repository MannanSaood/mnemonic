// A merge sort splits a million records in halves down to small pieces. Each worker keeps the halves it
// has put aside in its own deque. The reader picks the number of workers, which end a thief takes from,
// and whether the merges are split too.
//
// Purpose. After this, the reader can answer: "Why does a thief take the oldest task, and what limits the speed?"
// The oldest task is the largest, so one theft gives work for a long time. And no number of workers beats the longest chain.
//
// One tick is the time to go once over 4,000 records. A theft costs 2 ticks. Round figures chosen for the model.

export const SIZE = 256, LEAF = 4, LEAF_FACTOR = 3, STEAL = 2, MERGE_CUT = 16;
export const WORKERS = [1, 4, 16] as const;
export type Workers = (typeof WORKERS)[number];
export type End = "old" | "new";
export type Merge = "whole" | "split";
export interface Setting { workers: Workers; end: End; merge: Merge }

/** Either a piece of work, or a fork into two with work after both are done. */
interface Task { size: number; cost: number; kids: [Task, Task] | null; then: Task | null; parent: Task | null; /** kids still running */ open: number; isThen: boolean }
export type Kind = "sort" | "merge" | "steal" | "idle";
export interface Span { worker: number; from: number; to: number; kind: Kind }
export interface Run { time: number; steals: number; /** average size of a stolen task, in thousands of records */ loot: number; idle: number; work: number; span: number; spans: Span[] }

const task = (size: number, cost: number): Task => ({ size, cost, kids: null, then: null, parent: null, open: 0, isThen: false });
function fork(size: number, a: Task, b: Task, then: Task): Task {
  const t: Task = { ...task(size, 0), kids: [a, b], then, open: 2 };
  a.parent = b.parent = then.parent = t;
  then.isThen = true;
  return t;
}
function mergeTask(size: number, how: Merge): Task {
  if (how === "whole" || size <= MERGE_CUT) return task(size, size);
  return fork(size, mergeTask(size / 2, how), mergeTask(size / 2, how), task(size, 1));
}
function sortTask(size: number, how: Merge): Task {
  if (size <= LEAF) return task(size, size * LEAF_FACTOR);
  return fork(size, sortTask(size / 2, how), sortTask(size / 2, how), mergeTask(size, how));
}
export const workOf = (t: Task): number => t.cost + (t.kids ? workOf(t.kids[0]) + workOf(t.kids[1]) + workOf(t.then!) : 0);
export const spanOf = (t: Task): number => t.cost + (t.kids ? Math.max(spanOf(t.kids[0]), spanOf(t.kids[1])) + spanOf(t.then!) : 0);

const played = new Map<string, Run>();
export function simulate(s: Setting): Run {
  const key = `${s.workers}/${s.end}/${s.merge}`;
  const r = played.get(key) ?? play(s);
  played.set(key, r);
  return r;
}

function play({ workers, end, merge }: Setting): Run {
  const root = sortTask(SIZE, merge), work = workOf(root), span = spanOf(root);
  const w = Array.from({ length: workers }, () => ({ now: null as Task | null, left: 0, kind: "idle" as Kind, deque: [] as Task[] }));
  let done = false, steals = 0, loot = 0, idle = 0, time = 0;
  const spans: Span[] = [], open: (Span | null)[] = w.map(() => null);
  /** Goes down to the first piece of real work and puts the other halves aside. */
  const begin = (i: number, t: Task) => {
    while (t.kids) { w[i].deque.push(t.kids[1]); t = t.kids[0]; }
    w[i].now = t; w[i].left = t.cost; w[i].kind = t.isThen || !t.parent || t.cost !== LEAF * LEAF_FACTOR ? "merge" : "sort";
  };
  /** After a task: whoever finishes the second half goes on with the merge. */
  const finish = (i: number, t: Task) => {
    w[i].now = null;
    for (;;) {
      const p = t.parent;
      if (!p) { done = true; return; }
      if (!t.isThen) { if (--p.open === 0) begin(i, p.then!); return; }
      t = p;
    }
  };
  begin(0, root);
  while (!done && time < 100_000) {
    w.forEach((x, i) => {
      if (x.now) return;
      const own = x.deque.pop();
      if (own) return begin(i, own);
      // Look around once, starting with the neighbour.
      for (let k = 1; k < workers; k++) {
        const v = w[(i + k) % workers].deque;
        if (!v.length) continue;
        const got = end === "old" ? v.shift()! : v.pop()!;
        steals++; loot += got.size;
        x.now = got; x.left = STEAL; x.kind = "steal";
        return;
      }
    });
    w.forEach((x, i) => {
      const kind: Kind = x.now ? x.kind : "idle", last = open[i];
      if (last && last.kind === kind && last.to === time) last.to++;
      else spans.push((open[i] = { worker: i, from: time, to: time + 1, kind }));
      if (!x.now) { idle++; return; }
      if (--x.left > 0) return;
      if (x.kind === "steal") begin(i, x.now); else finish(i, x.now);
    });
    time++;
  }
  return { time, steals, loot: steals ? Math.round((loot / steals) * 4) : 0, idle: idle / (time * workers), work, span, spans };
}

/** No schedule can be faster than this. */
export const floor = (s: Setting) => { const r = simulate(s); return Math.max(r.span, Math.ceil(r.work / s.workers)); };
export const speedup = (s: Setting) => { const r = simulate(s); return r.work / r.time; };

/* ---------------- the playground ---------------- */

export type Guess = "15" | "12" | "4";
export const ANSWER: Guess = "4";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "workers"; workers: Workers } | { type: "end"; end: End } | { type: "merge"; merge: Merge } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ workers: 16, end: "old", merge: "whole", guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.workers === b.workers && a.end === b.end && a.merge === b.merge;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));
export const revealed = (s: State) => s.tried.some((t) => t.workers === 16 && t.merge === "whole");
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "workers": return { ...s, workers: a.workers };
    case "end": return { ...s, end: a.end };
    case "merge": return { ...s, merge: a.merge };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { workers: s.workers, end: s.end, merge: s.merge }].slice(-8) };
    case "reset": return init();
  }
}
export function verdict(s: Setting): { good: boolean; text: string } {
  const r = simulate(s), up = speedup(s).toFixed(1), idle = Math.round(r.idle * 100);
  if (s.workers === 1) return { good: true, text: `One worker does all ${r.work.toLocaleString("en-US")} ticks of work. Nobody to steal from, and nobody idle.` };
  if (r.span > r.work / s.workers) return { good: false, text: `${up} times as fast with ${s.workers} workers, and they were idle ${idle}% of the time. The longest chain takes ${r.span} ticks, and nothing can be faster than that.` };
  if (idle > 25) return { good: false, text: `${up} times as fast, and the workers were idle ${idle}% of the time. Near the end there are fewer merges than workers.` };
  return { good: true, text: `${up} times as fast with ${s.workers} workers. ${r.steals} thefts of about ${r.loot},000 records kept them busy.` };
}
