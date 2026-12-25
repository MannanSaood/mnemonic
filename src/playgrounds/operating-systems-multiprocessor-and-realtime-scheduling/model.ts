// A heartbeat (high priority), compressors (medium) and a logger (low) share some cores. Heartbeat and
// logger share a lock. The reader picks cores, compressors and whether the lock lends its priority.
//
// Purpose. After this, the reader can answer: "Why is my most important thread late?"
// Because it waits for a lock, and the thread that holds it gets no core.
//
// Time runs in ms. The most important ready threads run, on any core. Moving between cores costs nothing here.

export const RUN = 60, PERIOD = 10, DEADLINE = 10;
/** The heartbeat works 1 ms, then 1 ms under the lock. The logger holds the lock for 3 ms, every 20 ms. */
export const BEAT_WORK = 1, BEAT_LOCKED = 1, LOG_LOCKED = 3, LOG_PERIOD = 20, BURST = 30;
export const CORES = [1, 2, 4] as const, COMPRESSORS = [1, 2, 4] as const;
export type Cores = (typeof CORES)[number];
export type Compressors = (typeof COMPRESSORS)[number];
export interface Setting { cores: Cores; compressors: Compressors; inherit: boolean }

export type Who = "beat" | "log" | "zip";
export type Look = "run" | "locked" | "wait-lock" | "wait-core" | "none";
export interface Lane { who: Who; name: string; /** what it did in each ms */ cells: Look[] }
export interface Beat { due: number; done: number | null }
export interface Outcome { lanes: Lane[]; beats: Beat[]; worst: number; late: number }

export function simulate({ cores, compressors, inherit }: Setting): Outcome {
  const lanes: Lane[] = [
    { who: "beat", name: "heartbeat", cells: [] },
    ...Array.from({ length: compressors }, (_, i): Lane => ({ who: "zip", name: `compressor ${i + 1}`, cells: [] })),
    { who: "log", name: "logger", cells: [] },
  ];
  const beats: Beat[] = [];
  const zip = Array.from({ length: compressors }, () => 0);
  let owner: "beat" | "log" | null = null, open = 0, work = 0, locked = 0, log = 0;
  for (let now = 0; now < RUN; now++) {
    if (now % PERIOD === 1) beats.push({ due: now, done: null });
    if (now % LOG_PERIOD === 0) log += LOG_LOCKED;
    if (now === 2) zip.fill(BURST);
    const due = open < beats.length;
    if (due && !work && !locked) { work = BEAT_WORK; locked = BEAT_LOCKED; }
    const blocked = due && work === 0 && owner === "log";
    // Ready threads, most important first.
    const logPriority = inherit && blocked ? 3.5 : 1;
    const ready = [
      ...(due && !blocked ? [{ lane: 0, p: 3 }] : []),
      ...zip.flatMap((left, i) => (left ? [{ lane: 1 + i, p: 2 }] : [])),
      ...(log ? [{ lane: lanes.length - 1, p: logPriority }] : []),
    ].sort((a, b) => b.p - a.p);
    const running = new Set(ready.slice(0, cores).map((r) => r.lane));
    // The logger needs the lock from its first ms on. The heartbeat may hold it in this ms.
    const beatLocks = running.has(0) && work === 0;
    if (beatLocks && owner === null) owner = "beat";
    const logStuck = log > 0 && owner === "beat";
    lanes.forEach((l, i) => {
      const on = running.has(i);
      if (i === 0) l.cells.push(!due ? "none" : blocked ? "wait-lock" : !on ? "wait-core" : work ? "run" : "locked");
      else if (l.who === "zip") l.cells.push(!zip[i - 1] ? "none" : on ? "run" : "wait-core");
      else l.cells.push(!log ? "none" : !on ? "wait-core" : logStuck ? "wait-lock" : "locked");
    });
    zip.forEach((left, i) => { if (left && running.has(1 + i)) zip[i]--; });
    if (log && running.has(lanes.length - 1) && !logStuck) {
      owner = "log"; log--;
      if (log % LOG_LOCKED === 0) owner = null;
    }
    if (running.has(0) && due) {
      if (work) work--;
      else { locked--; if (!locked) { owner = null; beats[open].done = now + 1; open++; } }
    }
  }
  const took = beats.map((b) => (b.done ?? RUN) - b.due);
  return { lanes, beats, worst: Math.max(...took), late: took.filter((t) => t > DEADLINE).length };
}

export function verdict(s: Setting): { good: boolean; text: string } {
  const o = simulate(s);
  const busy = s.compressors >= s.cores;
  if (o.late) return { good: false, text: `The heartbeat needed ${o.worst} ms at worst, and ${o.late} of ${o.beats.length} came too late. It waited for the logger's lock, and the logger waited for a core. The compressors had ${s.cores === 1 ? "the only one" : "every one of them"}.` };
  if (s.inherit && busy) return { good: true, text: `${o.worst} ms at worst. While the heartbeat waits, the logger runs with its priority, goes before the compressors, and frees the lock.` };
  return { good: true, text: `${o.worst} ms at worst. One core was left for the logger, so it could finish and free the lock. That holds until there is one more compressor for each free core.` };
}

export type Guess = "2" | "5" | "34";
export const ANSWER: Guess = "34";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "cores"; cores: Cores } | { type: "compressors"; compressors: Compressors } | { type: "inherit"; inherit: boolean } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ cores: 1, compressors: 1, inherit: false, guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.cores === b.cores && a.compressors === b.compressors && a.inherit === b.inherit;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));
export const revealed = (s: State) => s.tried.some((t) => t.cores === 1 && t.compressors === 1 && !t.inherit);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "cores": return { ...s, cores: a.cores };
    case "compressors": return { ...s, compressors: a.compressors };
    case "inherit": return { ...s, inherit: a.inherit };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { cores: s.cores, compressors: s.compressors, inherit: s.inherit }].slice(-8) };
    case "reset": return init();
  }
}
