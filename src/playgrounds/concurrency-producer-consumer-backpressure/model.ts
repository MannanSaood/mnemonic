// Audit events on their way to a slow store. Requests produce events, a queue holds them, and one
// writer stores 100 a second. The reader chooses the traffic, the length of the queue and what
// happens when it is full, and watches half an hour of the queue.
//
// Purpose. After this, the reader can answer: "Would a longer queue have saved us?" It saves you
// from a burst, because the writer catches up afterwards. When the writer is slower on average, the
// length only sets the minute at which the queue is full. From then on producers wait, events are
// dropped, or the process runs out of memory.
//
// Time runs in seconds. In each second the events arrive, then the writer takes up to its rate, and
// what does not fit is dropped or stays with the producers.

export const SECONDS = 1800;
export const EVENT_KB = 2, MEMORY_MB = 64;
/** An unbounded queue kills the process at this length. */
export const MEMORY_EVENTS = (MEMORY_MB * 1000) / EVENT_KB;
export type Traffic = "bursts" | "steady";
export const TRAFFIC_NAMES: Record<Traffic, string> = { bursts: "bursts, 84 a second on average", steady: "steady, 120 a second" };
export type Size = 500 | 2000 | 8000 | 0;
export const SIZES: Size[] = [500, 2000, 8000, 0];
export const sizeName = (s: Size) => (s === 0 ? "no bound" : s.toLocaleString("en-US"));
export type Full = "wait" | "drop";
export type Rate = 100 | 130;
export interface Setup { traffic: Traffic; size: Size; full: Full; rate: Rate }

export const BURST = { every: 300, lasts: 30, high: 300, low: 60 };
export const offered = (t: Traffic, s: number) => (t === "steady" ? 120 : s % BURST.every < BURST.lasts ? BURST.high : BURST.low);

export interface Run {
  /** events in the queue at the end of each second */ queue: number[];
  /** events dropped in each second */ drops: number[];
  /** events that producers still hold, per second */ held: number[];
  made: number; written: number; dropped: number;
  /** first second in which something did not fit */ fullAt: number | null;
  crashAt: number | null; /** events lost with the process */ lostInCrash: number;
  /** longest time an event spent in the queue, s */ oldest: number;
  /** longest time a producer had to wait, s */ longestWait: number;
}

export function simulate(u: Setup): Run {
  const r: Run = { queue: [], drops: [], held: [], made: 0, written: 0, dropped: 0, fullAt: null, crashAt: null, lostInCrash: 0, oldest: 0, longestWait: 0 };
  let q = 0, held = 0;
  for (let s = 0; s < SECONDS; s++) {
    const made = offered(u.traffic, s);
    r.made += made;
    held += made;
    const room = u.size === 0 ? Infinity : u.size - q + Math.min(u.rate, q + held);
    const put = Math.min(held, room);
    q += put;
    held -= put;
    const wrote = Math.min(u.rate, q);
    q -= wrote;
    r.written += wrote;
    if (held > 0 && r.fullAt === null) r.fullAt = s;
    let drop = 0;
    if (u.full === "drop") { drop = held; r.dropped += held; held = 0; }
    r.queue.push(q); r.drops.push(drop); r.held.push(held);
    r.oldest = Math.max(r.oldest, q / u.rate);
    r.longestWait = Math.max(r.longestWait, held / u.rate);
    if (u.size === 0 && q >= MEMORY_EVENTS) { r.crashAt = s; r.lostInCrash = q; break; }
  }
  return r;
}

export type Outcome = "fits" | "waits" | "drops" | "crash";
export const outcome = (r: Run): Outcome => (r.crashAt !== null ? "crash" : r.dropped ? "drops" : r.fullAt !== null ? "waits" : "fits");

export const clock = (s: number) => (s < 60 ? `${Math.round(s)} s` : s % 60 < 1 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`);
export const num = (n: number) => Math.round(n).toLocaleString("en-US");

/* ---------------- the playground ---------------- */

export type Guess = "2000" | "8000" | "none";
export const ANSWER: Guess = "none";
export interface State { setup: Setup; guess: Guess | null; tried: Setup[] }
export type Action = { type: "guess"; guess: Guess } | { type: "set"; part: Partial<Setup> } | { type: "reset" };

export const START: Setup = { traffic: "steady", size: 500, full: "drop", rate: 100 };
export const init = (): State => ({ setup: START, guess: null, tried: [START] });
export const key = (u: Setup) => `${u.traffic} ${u.size} ${u.size === 0 ? "" : u.full} ${u.rate}`;
/** Queue lengths tried while the writer was too slow on average. */
export const slowSizes = (s: State) => SIZES.filter((z) => s.tried.some((u) => u.traffic === "steady" && u.rate === 100 && u.size === z));
/** Revealed when the longest queue or none at all has failed too. */
export const revealed = (s: State) => slowSizes(s).some((z) => z === 8000 || z === 0);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "set": {
      const setup = { ...s.setup, ...a.part };
      return { ...s, setup, tried: s.tried.some((u) => key(u) === key(setup)) ? s.tried : [...s.tried, setup].slice(-6) };
    }
    case "reset": return init();
  }
}

export function verdict(u: Setup, r = simulate(u)): { good: boolean; text: string } {
  switch (outcome(r)) {
    case "crash": return { good: false, text: `Out of memory after ${clock(r.crashAt!)}. The ${num(r.lostInCrash)} events in the queue are lost with the process, and nobody had been told that anything was wrong.` };
    case "drops": return { good: false, text: `Full after ${clock(r.fullAt!)}. From then on events are dropped when there is no room: ${num(r.dropped)} in half an hour. Every one of them can be counted.` };
    case "waits": return u.traffic === "steady"
      ? { good: false, text: `Full after ${clock(r.fullAt!)}. Nothing is lost, and producers have to slow down to ${u.rate} a second. After half an hour they are ${clock(r.longestWait)} behind.` }
      : { good: true, text: `Full after ${clock(r.fullAt!)}. Nothing is lost. During a burst producers wait up to ${clock(r.longestWait)}, and between bursts they catch up.` };
    default: return { good: true, text: `Nothing is lost and nobody waits for room. The queue peaks at ${num(Math.max(...r.queue))} events, and an event waits ${clock(r.oldest)} at most.` };
  }
}
