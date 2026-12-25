// Maps, perf buffers and ring buffers: survive the deploy.
//
// After this, the reader can answer: when does a ring buffer lose events, does a larger one help,
// and how would I know?
//
// A deploy starts 4,000 programs a second. The ring holds size / record events. The reader takes
// out at its own speed. Simulated in steps of 10 ms, so all losses follow from the rates and sizes.

export const RATE = 4000, TICK_MS = 10;
export type Ring = 256 | 1024 | 4096; // KB
export type Rec = 256 | 64; // bytes in the ring, with the 8-byte header
export type Reader = "single" | "batch";
export type Burst = 5 | 30; // seconds
export const SPEED: Record<Reader, number> = { single: 1000, batch: 5000 };
export interface Setup { ring: Ring; rec: Rec; reader: Reader; burst: Burst; counted: boolean }
export const START: Setup = { ring: 256, rec: 256, reader: "single", burst: 5, counted: false };

export const room = (s: Setup) => (s.ring * 1024) / s.rec;

export interface Run {
  produced: number; stored: number; lost: number; peak: number;
  /** seconds until the first loss, or null */ fullAt: number | null;
  /** fill level, 0..1, at 40 moments of the burst */ fill: number[]; lossAt: boolean[];
}

export function simulate(s: Setup): Run {
  const cap = room(s), add = (RATE * TICK_MS) / 1000, take = (SPEED[s.reader] * TICK_MS) / 1000;
  const ticks = (s.burst * 1000) / TICK_MS, every = ticks / 40;
  let inside = 0, produced = 0, stored = 0, lost = 0, peak = 0;
  let fullAt: number | null = null, since = 0;
  const fill: number[] = [], lossAt: boolean[] = [];
  for (let t = 0; t < ticks; t++) {
    produced += add;
    const fits = Math.min(add, cap - inside);
    if (fits < add) { lost += add - fits; fullAt ??= (t * TICK_MS) / 1000; }
    inside += fits;
    peak = Math.max(peak, inside);
    const out = Math.min(take, inside);
    inside -= out; stored += out;
    if ((t + 1) % every === 0) { fill.push(inside / cap); lossAt.push(lost > since); since = lost; }
  }
  return { produced, stored: stored + inside, lost, peak, fullAt, fill, lossAt }; // the rest is read after the burst
}

/** What the agent's own status line says. Without a counter it cannot know. */
export const status = (s: Setup, r: Run): string =>
  s.counted ? `${n(r.stored)} events written, ${n(r.lost)} lost` : `${n(r.stored)} events written, no errors`;
export const n = (x: number) => Math.round(x).toLocaleString("en-US");

export type Guess = "waits" | "oldest" | "new";
export interface State { guess: Guess | null; setup: Setup; ran: boolean; safe: string[]; runs: number }
export type Action = { type: "guess"; value: Guess } | { type: "set"; value: Partial<Setup> } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: START, ran: false, safe: [], runs: 0 });
export const revealed = (s: State) => s.runs > 0;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "set": return { ...s, setup: { ...s.setup, ...a.value }, ran: false };
    case "run": return { ...s, ran: true, runs: s.runs + 1 };
    case "reset": return init();
  }
}

export function explain(s: Setup, r: Run): string {
  const extra = RATE - SPEED[s.reader];
  if (extra <= 0) return `The reader takes out ${n(SPEED[s.reader])} a second and ${n(RATE)} come in. The ring stays almost empty, however long the deploy lasts.`;
  if (r.lost === 0) return `${n(extra)} events a second pile up. The ring holds ${n(room(s))}, which is just enough for ${s.burst} seconds.`;
  return `${n(extra)} events a second pile up. The ring holds ${n(room(s))}, so it was full after ${r.fullAt!.toFixed(1)} seconds. From then on, ${Math.round((extra / RATE) * 100)}% of the events were lost.`;
}
