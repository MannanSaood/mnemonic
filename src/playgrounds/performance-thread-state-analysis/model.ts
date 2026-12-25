// Thread state analysis: four invoice workers with the same complaint, 400 ms an invoice, and
// four different reasons. Worker threads loop over fetch logo, render, upload on a few CPUs.
//
// After this, the reader can answer: "a request takes 400 ms; which state holds that time, and
// will the fix I have in mind touch it?"
//
// A 1 ms tick simulation: a round-robin run queue with 4 ms turns, one first-in first-out lock,
// and waits that need no CPU. The durations are chosen for the lesson. Pure functions, tested.

export type St = "run" | "ready" | "lock" | "net";
export const STATES: St[] = ["run", "ready", "lock", "net"];
export type Inc = "a" | "b" | "c" | "d";
export const INCS: Inc[] = ["a", "b", "c", "d"];
export type Fix = "render" | "cpus" | "lock" | "upload" | "workers";
export const FIXES: Fix[] = ["render", "cpus", "lock", "upload", "workers"];

export interface Setup { workers: number; cpus: number; fetch: number; locked: boolean; render: number; upload: number }

export const SETUP: Record<Inc, Setup> = {
  a: { workers: 16, cpus: 8, fetch: 25, locked: true, render: 50, upload: 60 },   // logos not cached yet
  b: { workers: 16, cpus: 2, fetch: 0, locked: true, render: 50, upload: 60 },    // moved to a small host
  c: { workers: 16, cpus: 8, fetch: 0, locked: true, render: 50, upload: 350 },   // storage is slow today
  d: { workers: 4, cpus: 8, fetch: 0, locked: true, render: 340, upload: 60 },    // very long invoices
};

export function apply(s: Setup, f: Fix | null): Setup {
  switch (f) {
    case "render": return { ...s, render: s.render / 2 };
    case "cpus": return { ...s, cpus: s.cpus * 2 };
    case "lock": return { ...s, locked: false };
    case "upload": return { ...s, upload: s.upload / 2 };
    case "workers": return { ...s, workers: s.workers * 2 };
    default: return s;
  }
}

export interface Seg { st: St; from: number; to: number }
export interface Result { ms: number; perSec: number; cpu: number; share: Record<St, number>; lanes: Seg[][] }

const TURN = 4, WARM = 4000, END = 12000;
export const WINDOW = 400; // ms of the timeline that the view draws

interface T { phase: "fetch" | "render" | "upload"; left: number; turn: number; st: St }

export function simulate(s: Setup): Result {
  const ts: T[] = [];
  const cpus: (number | null)[] = Array(s.cpus).fill(null);
  const ready: number[] = [], lockQ: number[] = [];
  let holder: number | null = null, jobs = 0, busy = 0;
  const time: Record<St, number> = { run: 0, ready: 0, lock: 0, net: 0 };
  const lanes: Seg[][] = Array.from({ length: s.workers }, () => []);

  const begin = (i: number) => {
    const t = ts[i];
    if (s.fetch === 0) return render(i);
    t.phase = "fetch"; t.left = s.fetch;
    if (!s.locked) { t.st = "net"; return; }
    if (holder === null) { holder = i; t.st = "net"; } else { t.st = "lock"; lockQ.push(i); }
  };
  const render = (i: number) => { const t = ts[i]; t.phase = "render"; t.left = s.render; t.turn = TURN; t.st = "ready"; ready.push(i); };

  // Start the workers spread over one cycle, so that they do not all move in step.
  for (let i = 0; i < s.workers; i++) ts.push({ phase: "upload", left: 1 + Math.round((i * WINDOW) / s.workers), turn: TURN, st: "net" });

  for (let now = 0; now < END; now++) {
    for (let c = 0; c < cpus.length; c++) if (cpus[c] === null && ready.length) { const i = ready.shift()!; cpus[c] = i; ts[i].st = "run"; ts[i].turn = TURN; }

    if (now >= WARM) {
      for (let i = 0; i < ts.length; i++) {
        const st = ts[i].st;
        time[st]++;
        if (st === "run") busy++;
        const at = now - WARM;
        if (at < WINDOW) {
          const l = lanes[i], last = l[l.length - 1];
          if (last && last.st === st) last.to = at + 1; else l.push({ st, from: at, to: at + 1 });
        }
      }
    }

    const waiting = ts.map((t) => t.st === "net"); // a thread that starts a wait now is not charged for this tick
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (waiting[i]) {
        if (--t.left > 0) continue;
        if (t.phase === "fetch") {
          if (holder === i) { holder = lockQ.shift() ?? null; if (holder !== null) ts[holder].st = "net"; }
          render(i);
        } else { if (now >= WARM) jobs++; begin(i); }
      }
    }
    for (let c = 0; c < cpus.length; c++) {
      const i = cpus[c];
      if (i === null) continue;
      const t = ts[i];
      t.left--; t.turn--;
      if (t.left <= 0) { cpus[c] = null; t.phase = "upload"; t.left = s.upload; t.st = "net"; }
      else if (t.turn <= 0) {
        if (ready.length) { cpus[c] = null; t.st = "ready"; ready.push(i); } else t.turn = TURN;
      }
    }
  }
  const span = END - WARM;
  const total = STATES.reduce((a, k) => a + time[k], 0);
  const ms = total / jobs;
  const share = Object.fromEntries(STATES.map((k) => [k, time[k] / jobs])) as Record<St, number>;
  return { ms, perSec: jobs / (span / 1000), cpu: busy / (span * s.cpus), share, lanes };
}

/** Milliseconds as the page prints them, to the nearest 5. */
export const shown = (ms: number) => Math.round(ms / 5) * 5;

const memo = new Map<string, Result>();
export function result(inc: Inc, fix: Fix | null): Result {
  const k = `${inc}${fix ?? ""}`;
  let r = memo.get(k);
  if (!r) memo.set(k, (r = simulate(apply(SETUP[inc], fix))));
  return r;
}

export const biggest = (r: Result): St => STATES.reduce((a, b) => (r.share[b] > r.share[a] ? b : a));
/** Did the fix make an invoice at least 10% faster? */
export const helped = (inc: Inc, fix: Fix) => result(inc, fix).ms < result(inc, null).ms * 0.9;

export type Guess = "half" | "bit" | "none";
export interface Try { inc: Inc; fix: Fix; looked: boolean }
export interface State { guess: Guess | null; inc: Inc; fix: Fix | null; looked: Inc[]; tries: Try[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "inc"; value: Inc } | { type: "look" }
  | { type: "fix"; value: Fix | null } | { type: "reset" };

export const init = (): State => ({ guess: null, inc: "a", fix: null, looked: [], tries: [] });
export const revealed = (s: State) => s.tries.some((t) => t.inc === "a" && t.fix === "render");
export const solved = (s: State) => INCS.filter((i) => s.tries.some((t) => t.inc === i && t.fix !== "workers" && helped(i, t.fix)));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "inc": return { ...s, inc: a.value, fix: null };
    case "look": return s.looked.includes(s.inc) ? s : { ...s, looked: [...s.looked, s.inc] };
    case "fix": {
      if (a.value === null) return { ...s, fix: null };
      const seen = s.tries.some((t) => t.inc === s.inc && t.fix === a.value);
      return { ...s, fix: a.value, tries: seen ? s.tries : [...s.tries, { inc: s.inc, fix: a.value, looked: s.looked.includes(s.inc) }] };
    }
    case "reset": return init();
  }
}
