// Purpose: after this, the reader can answer "If the timer stops a thread in the middle of
// count += 1, what is lost, and how often does that happen?"
// Insight: the update is three instructions. A switch between the read and the write throws away
// everything the other thread counted in its whole time slice. Only 2 places in the loop do that,
// so the bug is as rare as the update is short next to the other work. A critical section makes
// those places harmless.
//
// One core, two workers. Worker A finishes one more part, worker B finishes six in its time slice.

export const START = 40;
export const B_PARTS = 6;
export const TOTAL = START + 1 + B_PARTS;

/** Where the timer interrupt lands in A's loop: just before this instruction. */
export type Place = "work" | "read" | "add" | "write" | "after";
export const PLACES: Place[] = ["work", "read", "add", "write", "after"];

export interface Line { who: "A" | "B" | "timer"; text: string; count: number; bad?: boolean }
export interface Outcome { lines: Line[]; count: number; lost: number; waited: boolean }

/** Play A's loop with one timer interrupt in it. */
export function play(place: Place, lock: boolean): Outcome {
  const lines: Line[] = [];
  let count = START, reg = 0, waited = false;
  const say = (who: Line["who"], text: string, bad = false) => lines.push({ who, text, count, ...(bad ? { bad } : {}) });
  const inside = place === "add" || place === "write"; // A has read and has not written yet
  const slice = () => {
    say("timer", "The timer fires. The kernel saves A's registers and runs B.");
    if (lock && inside) {
      waited = true;
      say("B", "B finishes a part and asks for the lock. A has it, so B sleeps and A gets the core back.");
      return;
    }
    count += B_PARTS;
    say("B", `B finishes ${B_PARTS} parts and counts them all.`);
    say("timer", inside ? `The timer fires again. A continues with ${reg} in its register.` : "The timer fires again. A continues.");
  };
  const at = (p: Place) => { if (place === p) slice(); };
  at("work");
  say("A", "A finishes its part.");
  at("read");
  reg = count;
  say("A", `A reads ${reg}.`);
  at("add");
  reg += 1;
  say("A", `A adds 1 and has ${reg}.`);
  at("write");
  const lost = count + 1 - reg;
  count = reg;
  say("A", lost ? `A writes ${reg} over ${reg - 1 + lost}.` : `A writes ${reg}.`, lost > 0);
  if (waited) {
    count += B_PARTS;
    say("B", `A leaves, B wakes up, and all ${B_PARTS} of its parts are counted.`);
  }
  at("after");
  return { lines, count, lost, waited };
}

export const SIZES = [10, 1000, 100_000] as const;
export type Size = (typeof SIZES)[number];
/** Places where a switch loses counts: before the add and before the write. */
export const LOSING = 2;
export const EXPORTS = 1000;
export const SWITCHES = 20;

/** Small repeatable random numbers in [0, 1). */
export function rng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Run many exports. Each one gets 20 switches at random places in a loop of `size` instructions. */
export function runMany(size: Size, lock: boolean, seed: number): number {
  const next = rng(seed);
  let hung = 0;
  for (let i = 0; i < EXPORTS; i++) {
    let hit = false;
    for (let k = 0; k < SWITCHES; k++) if (Math.floor(next() * size) >= size - LOSING) hit = true;
    if (hit && !lock) hung++;
  }
  return hung;
}

export type Guess = "none" | "one" | "six";
export interface Run { size: Size; lock: boolean; hung: number }
export interface State {
  lock: boolean;
  place: Place | null;
  tried: Partial<Record<Place, number>>;
  size: Size;
  runs: Run[];
  seed: number;
  guess: Guess | null;
  /** the reader has seen a losing switch */
  hit: boolean;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "place"; place: Place }
  | { type: "lock"; on: boolean }
  | { type: "size"; size: Size }
  | { type: "run" }
  | { type: "reset" };

export const init = (): State => ({ lock: false, place: null, tried: {}, size: 1000, runs: [], seed: 7, guess: null, hit: false });
export const runOf = (s: State, size: Size, lock: boolean) => s.runs.find((r) => r.size === size && r.lock === lock);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "place": {
      const { lost } = play(a.place, s.lock);
      return { ...s, place: a.place, tried: { ...s.tried, [a.place]: lost }, hit: s.hit || lost > 0 };
    }
    case "lock": return { ...s, lock: a.on, place: null, tried: {} };
    case "size": return { ...s, size: a.size };
    case "run": {
      const r: Run = { size: s.size, lock: s.lock, hung: runMany(s.size, s.lock, s.seed) };
      return { ...s, seed: s.seed + 1, runs: [...s.runs.filter((q) => q.size !== r.size || q.lock !== r.lock), r] };
    }
    case "reset": return init();
  }
}
