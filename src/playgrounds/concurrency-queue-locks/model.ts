// Many cores want one lock, again and again. The reader compares waiting on one shared word with waiting in
// a queue, first in a quiet run and then with a waiter that loses its core.
//
// Purpose. After this, the reader can answer: "What does a queue lock gain on many cores, and what does it risk?"
// A handover costs the same for any number of waiters, and everybody gets a turn. But if the next in line is
// paused, everybody stands still.

export const CORES = [4, 16, 64] as const;
export type Cores = (typeof CORES)[number];
export type Kind = "word" | "queue";
export interface Setting { cores: Cores; kind: Kind; pause: boolean }

/** All times are in ticks. One tick is one trip of a cache line from core to core. */
export const HOLD = 10;
export const USES = 1000;
export const PAUSE = 5000;
export const PAUSE_AT = 500;

export interface Run { time: number; perUse: number; trips: number; longest: number; standstill: number; /** share of the time in which somebody held the lock */ useful: number }

/** Ticks from one release to the next, if the next holder is on its core. */
export function perUse(kind: Kind, waiters: number): number {
  if (kind === "queue") return HOLD + 2; // one write to the next one's node, and one read by it
  // The release is a write. Then all waiters read the word, and the winner's swap comes after these reads.
  // The swaps of the others follow. The holder's own release has to wait for them, since it needs the same line.
  return 1 + waiters + 1 + Math.max(HOLD, waiters - 1);
}
/** Trips of the cache line for one use. */
export const tripsPerUse = (kind: Kind, waiters: number) => (kind === "queue" ? 4 : 1 + 2 * waiters);

export function simulate(s: Setting): Run {
  const waiters = s.cores - 1, each = perUse(s.kind, waiters);
  // Everybody waits, except for one core that holds the lock. It gets back in line when it is done.
  let line = Array.from({ length: waiters }, (_, i) => ({ core: i + 1, since: 0 })), holder = 0, x = 12345;
  let time = 0, longest = 0, standstill = 0, paused = -1, back = 0;
  for (let use = 0; use < USES; use++) {
    time += each;
    if (s.pause && use === PAUSE_AT) { paused = line[0].core; back = time + PAUSE; }
    if (time >= back) paused = -1;
    line.push({ core: holder, since: time });
    let pick = 0;
    if (s.kind === "word") {
      const awake = line.slice(0, -1).map((w, i) => ({ w, i })).filter(({ w }) => w.core !== paused);
      x = (x * 48271) % 2147483647;
      pick = awake[Math.floor((x / 2147483647) * awake.length)].i;
    } else if (line[0].core === paused) { standstill += back - time; time = back; paused = -1; }
    const next = line[pick];
    longest = Math.max(longest, time - next.since);
    holder = next.core;
    line = line.filter((_, i) => i !== pick);
  }
  for (const w of line) longest = Math.max(longest, time - w.since);
  return { time, perUse: each, trips: tripsPerUse(s.kind, waiters), longest, standstill, useful: (USES * HOLD) / time };
}

export type Guess = "same" | "three" | "ten";
export const ANSWER: Guess = "ten";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "cores"; cores: Cores } | { type: "kind"; kind: Kind } | { type: "pause"; pause: boolean } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ cores: 64, kind: "word", pause: false, guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.cores === b.cores && a.kind === b.kind && a.pause === b.pause;
export const has = (s: State, t: Setting) => s.tried.some((x) => same(x, t));
export const isRun = (s: State) => has(s, s);
export const revealed = (s: State) => (["word", "queue"] as const).every((kind) => has(s, { cores: 64, kind, pause: false }));
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "cores": return { ...s, cores: a.cores };
    case "kind": return { ...s, kind: a.kind };
    case "pause": return { ...s, pause: a.pause };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { cores: s.cores, kind: s.kind, pause: s.pause }].slice(-8) };
    case "reset": return init();
  }
}
