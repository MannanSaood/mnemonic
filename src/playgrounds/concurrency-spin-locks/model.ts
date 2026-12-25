// Workers share one token bucket behind one lock. The reader picks how many workers
// and cores there are, how long the lock is held and how a waiter waits, then runs one millisecond.
//
// Purpose. After this, the reader can answer: "When may a thread wait for a lock in a loop?"
// Only when the lock is held for less time than a sleep and wake-up costs and the holder is running
// on another core. And waiters that all write the lock's cache line slow the holder down too.
//
// Time runs in ticks of 50 ns, the time in which the lock's cache line serves one write, or all
// reads that are waiting for it at that moment. Round figures chosen for the model: 1 µs of core
// time to go to sleep and 1 µs to wake somebody, 5 µs until the sleeper runs, about 1 µs of other work
// between two takes, and turns of 100 µs when there are more workers than cores.

export const TICK_US = 0.05;
/** Other work between two takes, on average. Each piece varies between half and one and a half times this. */
export const WORK = 20;
export const WAKE = 100;
/** Core time of the system call that puts a worker to sleep, or wakes one. */
export const CALL = 20;
export const SLICE = 2000;
export const RUN = 20_000;
export const WORKERS = [4, 8, 16] as const;
export const coresFor = (workers: number) => (workers === 16 ? 16 : 4);
export const HOLDS = [2, 20, 400] as const;
export type Workers = (typeof WORKERS)[number];
export type Hold = (typeof HOLDS)[number];
export const HOLD_NAMES: Record<Hold, string> = { 2: "0.1 µs", 20: "1 µs", 400: "20 µs" };
export type Way = "swap" | "read" | "back" | "mix" | "sleep";
export const WAYS: Way[] = ["swap", "read", "back", "mix", "sleep"];
export const WAY_NAMES: Record<Way, string> = { swap: "swap in a loop", read: "read, then swap", back: "+ back off", mix: "+ then sleep", sleep: "sleep at once" };

export interface Settings { workers: Workers; hold: Hold; way: Way }
export type Kind = "use" | "spin" | "call" | "idle";
/** One core over some ticks: what it did, and for which worker. */
export interface Span { core: number; from: number; to: number; kind: Kind; held: boolean; who: number }
export interface Run {
  takes: number; /** writes to the lock's line per take */ writes: number;
  /** parts of the cores' time */ use: number; spin: number; call: number; idle: number;
  /** ticks in which the lock was taken and its holder had no core */ stalled: number;
  spans: Span[]; /** when the holder had no core */ gaps: { from: number; to: number }[]; /** first tick at which a holder lost its core */ lostAt: number | null;
}

type Phase = "work" | "look" | "ask" | "pause" | "hold" | "free" | "doze" | "rouse" | "asleep";
interface Thread { phase: Phase; left: number; fails: number; spun: number }

const played = new Map<string, Run>();
export function simulate(s: Settings): Run {
  const key = `${s.workers}/${s.hold}/${s.way}`;
  const r = played.get(key) ?? play(s);
  played.set(key, r);
  return r;
}

/** Longest pause between two looks, in ticks. */
const MAX_PAUSE = 32;

function play({ workers, hold, way }: Settings): Run {
  const CORES = coresFor(workers);
  let seed = 7;
  /** a piece of work: varied, and the same in every run */
  const piece = () => { seed = (seed * 16807) % 2147483647; return WORK / 2 + (seed % (WORK + 1)); };
  const ts: Thread[] = Array.from({ length: workers }, () => ({ phase: "work", left: piece(), fails: 0, spun: 0 }));
  /** worker on each core */ const on: (number | null)[] = Array.from({ length: CORES }, (_, c) => (c < workers ? c : null));
  const ready = Array.from({ length: Math.max(0, workers - CORES) }, (_, i) => i + CORES);
  /** when each core's turn ends; staggered, as real cores do not switch together */
  const turn = on.map((_, c) => SLICE - c * 487);
  const sleepers: number[] = [], waking: { who: number; at: number }[] = [];
  const line: { who: number; op: "read" | "swap" | "free" }[] = [];
  let owner: number | null = null, takes = 0, writes = 0, stalled = 0, lostAt: number | null = null;
  const sum = { use: 0, spin: 0, call: 0, idle: 0 };
  const spans: Span[] = [], open: (Span | null)[] = on.map(() => null), gaps: Run["gaps"] = [];

  const again = (i: number) => {
    const t = ts[i];
    t.fails++;
    if (way === "sleep" || (way === "mix" && t.spun >= WAKE)) { t.phase = "doze"; t.left = CALL; t.fails = 0; t.spun = 0; return; }
    if (way === "back" || way === "mix") { t.phase = "pause"; t.left = Math.min(MAX_PAUSE, 2 ** t.fails) + i; return; }
    if (way === "read") look(i); else want(i);
  };
  const look = (i: number) => { ts[i].phase = "look"; line.push({ who: i, op: "read" }); };
  const want = (i: number) => { ts[i].phase = "ask"; line.push({ who: i, op: "swap" }); };
  const took = (i: number) => { const t = ts[i]; owner = i; takes++; t.phase = "hold"; t.left = hold; t.fails = 0; t.spun = 0; };

  for (let now = 0; now < RUN; now++) {
    // Sleepers that are awake now line up for a core.
    while (waking.length && waking[0].at <= now) { const { who } = waking.shift()!; ts[who].phase = "ask"; ready.push(who); }
    for (let c = 0; c < CORES; c++) {
      const i = on[c];
      if (i !== null && (ts[i].phase === "asleep" || (now >= turn[c] && ready.length > 0 && ts[i].phase !== "free"))) {
        if (ts[i].phase !== "asleep") {
          ready.push(i);
          if (owner === i) lostAt ??= now;
          const at = line.findIndex((x) => x.who === i); // it asks again when it is back
          if (at >= 0) line.splice(at, 1);
        }
        on[c] = null;
      }
      if (on[c] === null && ready.length) { const n = on[c] = ready.shift()!; turn[c] = now + SLICE; if (ts[n].phase === "ask") want(n); else if (ts[n].phase === "look") look(n); }
      else if (now >= turn[c]) turn[c] = now + SLICE;
    }
    // Every running worker does one tick.
    for (let c = 0; c < CORES; c++) {
      const i = on[c];
      const t = i === null ? null : ts[i];
      const kind: Kind = !t ? "idle" : t.phase === "work" || t.phase === "hold" || t.phase === "free" ? "use" : t.phase === "doze" || t.phase === "rouse" ? "call" : "spin";
      sum[kind]++;
      const held = i !== null && owner === i, last = open[c];
      if (last && last.kind === kind && last.held === held && last.who === (i ?? -1)) last.to = now + 1;
      else { const s: Span = { core: c, from: now, to: now + 1, kind, held, who: i ?? -1 }; open[c] = s; spans.push(s); }
      if (!t || i === null) continue;
      if (kind === "spin") t.spun++;
      if (t.phase === "work" && --t.left <= 0) want(i);
      else if (t.phase === "hold" && --t.left <= 0) { t.phase = "free"; line.push({ who: i, op: "free" }); }
      else if (t.phase === "pause" && --t.left <= 0) look(i);
      else if (t.phase === "rouse" && --t.left <= 0) { t.phase = "work"; t.left = piece(); }
      else if (t.phase === "doze" && --t.left <= 0) {
        // The kernel looks once more before it puts the worker to sleep.
        if (owner === null) want(i); else { t.phase = "asleep"; sleepers.push(i); }
      }
    }
    if (owner !== null && !on.includes(owner)) {
      stalled++;
      const g = gaps.at(-1);
      if (g && g.to === now) g.to = now + 1; else gaps.push({ from: now, to: now + 1 });
    }
    // The line serves one write, or every read that waits for it.
    if (line[0]?.op === "read") {
      const reads = line.filter((x) => x.op === "read");
      line.splice(0, line.length, ...line.filter((x) => x.op !== "read"));
      for (const { who } of reads) {
        if (owner === null) want(who);
        else if (way === "read") ts[who].phase = "look"; // it has a copy now, and waits for the line to change
        else again(who);
      }
    } else if (line.length) {
      const { who, op } = line.shift()!;
      writes++;
      if (op === "free") {
        owner = null;
        ts[who].phase = "work"; ts[who].left = piece();
        const next = sleepers.shift();
        if (next !== undefined) { waking.push({ who: next, at: now + WAKE }); ts[who].phase = "rouse"; ts[who].left = CALL; }
      } else if (owner === null) took(who);
      else again(who);
      // A write takes the copies away, so waiters that read their copy must fetch the line again.
      if (way === "read") ts.forEach((t, i) => { if (t.phase === "look" && on.includes(i) && !line.some((x) => x.who === i)) line.push({ who: i, op: "read" }); });
    }
  }
  const all = CORES * RUN;
  return { takes, writes: writes / Math.max(1, takes), use: sum.use / all, spin: sum.spin / all, call: sum.call / all, idle: sum.idle / all, stalled, spans, gaps, lostAt };
}

/** The part of the run that the picture shows: around the first lost core, or the start. */
export function view(s: Settings): { from: number; to: number } {
  const r = simulate(s);
  if (r.lostAt !== null) { const from = Math.max(0, r.lostAt - 600); return { from, to: from + 3000 }; }
  return { from: 0, to: s.hold === 400 ? 2400 : 160 };
}

/* ---------------- the playground ---------------- */

export type Guess = "four" | "same" | "third";
export const ANSWER: Guess = "third";
export interface State extends Settings { guess: Guess | null; tried: Settings[] }
export type Action =
  | { type: "guess"; guess: Guess } | { type: "workers"; workers: Workers } | { type: "hold"; hold: Hold } | { type: "way"; way: Way }
  | { type: "run" } | { type: "reset" };
export const MAX_TRIED = 8;
export const init = (): State => ({ workers: 4, hold: 2, way: "swap", guess: null, tried: [] });
export const same = (a: Settings, b: Settings) => a.workers === b.workers && a.hold === b.hold && a.way === b.way;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));
export const revealed = (s: State) => s.tried.some((t) => t.workers === 16 && t.hold === 2 && t.way === "swap");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "workers": return { ...s, workers: a.workers };
    case "hold": return { ...s, hold: a.hold };
    case "way": return { ...s, way: a.way };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { workers: s.workers, hold: s.hold, way: s.way }].slice(-MAX_TRIED) };
    case "reset": return init();
  }
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const n = (x: number) => x.toLocaleString("en-US");

/** The best way for these workers and this hold time, by takes. */
export const best = (s: Settings) => Math.max(...WAYS.map((way) => simulate({ ...s, way }).takes));

export function verdict(s: Settings): { good: boolean; text: string } {
  const r = simulate(s), top = best(s);
  if (r.stalled > 0.1 * RUN) return { good: false, text: `For ${pct(r.stalled / RUN)} of the time the holder had no core, because the others were using all of them to wait. Nobody could finish until it got its turn.` };
  if (r.takes < 0.8 * top && r.writes > 5) return { good: false, text: `Each take cost ${Math.round(r.writes)} writes to the lock's line. The holder's own write, the one that frees the lock, stands in line behind them.` };
  if (r.takes < 0.8 * top) return { good: false, text: `The lock was free again long before a sleeper was awake. Going to sleep and waking up took ${pct(r.call)} of the cores' time, and ${pct(r.idle)} was left unused.` };
  if (r.spin > 0.4) return { good: false, text: `The lock changes hands about as often as it can. But the cores spent ${pct(r.spin)} of their time in waiting loops, time that other work could have used.` };
  return { good: true, text: `${n(r.takes)} takes, close to the best for this case, and ${pct(r.spin)} of the cores' time went into waiting loops.` };
}
